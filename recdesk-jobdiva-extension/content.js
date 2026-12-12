// Runs inside every frame of the active JobDiva tab (via chrome.scripting.executeScript)
(() => {
  function norm(str) {
    return (str || "").replace(/\s+/g, " ").trim();
  }

  function stripArrows(str) {
    return norm((str || "").replace(/[▼▾▲▴▸►]/g, " "));
  }

  function isArrowOrJunk(str) {
    const s = stripArrows(str);
    if (!s) return true;
    if (/^[-–—_$.,:;!?/\\|*#xXvV]+$/.test(s)) return true;
    if (s === "----" || s.toLowerCase() === "none" || s.toLowerCase() === "select") return true;
    return false;
  }

  function isVisible(el) {
    if (!el) return false;
    const style = window.getComputedStyle(el);
    if (style.display === "none" || style.visibility === "hidden") return false;
    if (el.offsetWidth === 0 && el.offsetHeight === 0 && el.getClientRects().length === 0) {
      return false;
    }
    return true;
  }

  function readSelectText(sel) {
    if (!sel || !sel.options || sel.selectedIndex < 0) return "";
    const opt = sel.options[sel.selectedIndex];
    const txt = stripArrows(opt ? opt.textContent || opt.value : "");
    return isArrowOrJunk(txt) ? "" : txt;
  }

  // Read any standard or custom dropdown/input value inside a Classic UI table cell, skipping "▼" glyphs
  function readCellControlValue(cell) {
    if (!cell) return "";

    const selects = Array.from(cell.querySelectorAll("select")).filter(isVisible);
    for (const sel of selects) {
      const txt = readSelectText(sel);
      if (txt) return txt;
    }

    const inputs = Array.from(cell.querySelectorAll("input, textarea")).filter((inp) => {
      const t = (inp.type || "text").toLowerCase();
      if (["hidden", "button", "submit", "checkbox", "radio", "reset"].includes(t)) return false;
      return isVisible(inp);
    });
    for (const inp of inputs) {
      const val = stripArrows(inp.value);
      if (!isArrowOrJunk(val)) return val;
    }

    // Fallback for custom HTML dropdown triggers (div/span/a/button holding text + ▼)
    const customNodes = Array.from(
      cell.querySelectorAll("[role='combobox'], [role='button'], button, a, span, div"),
    ).filter(isVisible);
    for (const node of customNodes) {
      if (node.querySelector("input, select")) continue;
      const txt = stripArrows(node.textContent);
      if (!isArrowOrJunk(txt) && txt.length <= 80) return txt;
    }

    const fallback = stripArrows(cell.innerText || cell.textContent);
    return !isArrowOrJunk(fallback) && fallback.length <= 80 ? fallback : "";
  }

  function extractStateFromCell(cell) {
    if (!cell) return "";
    const candidates = [];
    for (const sel of Array.from(cell.querySelectorAll("select")).filter(isVisible)) {
      const t = readSelectText(sel);
      if (t) candidates.push(t);
    }
    for (const inp of Array.from(cell.querySelectorAll("input")).filter(isVisible)) {
      const t = (inp.type || "text").toLowerCase();
      if (["hidden", "button", "submit"].includes(t)) continue;
      const v = stripArrows(inp.value);
      if (!isArrowOrJunk(v)) candidates.push(v);
    }
    const rawCell = stripArrows(cell.innerText || cell.textContent);
    if (!isArrowOrJunk(rawCell)) candidates.push(rawCell);

    for (const c of candidates) {
      const codeMatch = c.match(/\b(AL|AK|AZ|AR|CA|CO|CT|DE|FL|GA|HI|ID|IL|IN|IA|KS|KY|LA|ME|MD|MA|MI|MN|MS|MO|MT|NE|NV|NH|NJ|NM|NY|NC|ND|OH|OK|OR|PA|RI|SC|SD|TN|TX|UT|VT|VA|WA|WV|WI|WY|DC)\b/);
      if (codeMatch) return codeMatch[1];
    }
    return candidates.find((c) => !isArrowOrJunk(c) && c.length <= 30) || "";
  }

  // Extract visible numeric rate inputs; preserves ranges like "$75-$95/hr" or single "$76.09/hr"
  function extractRateFromCell(cell) {
    if (!cell) return "";
    const validRateRe = /^\$?\s*\d[\d,]*(?:\.\d+)?$/;
    const nums = [];

    const inputs = Array.from(cell.querySelectorAll("input"));
    for (const inp of inputs) {
      const t = (inp.type || "text").toLowerCase();
      if (["hidden", "button", "submit", "checkbox", "radio", "reset"].includes(t)) continue;
      if (!isVisible(inp)) continue;
      const raw = (inp.value || "").trim();
      const cleaned = raw.replace(/[$,\s]/g, "");
      if (!cleaned || !validRateRe.test(cleaned)) continue;
      const num = parseFloat(cleaned);
      if (!Number.isNaN(num) && num > 0) {
        nums.push({ val: num, text: cleaned });
      }
    }

    if (nums.length === 0) return "";

    let unit = "/hr";
    const selects = Array.from(cell.querySelectorAll("select")).filter(isVisible);
    const cellText = stripArrows(cell.innerText || cell.textContent).toLowerCase();

    for (const sel of selects) {
      const txt = readSelectText(sel).toLowerCase();
      if (txt.includes("year") || txt.includes("yr") || txt.includes("annual")) { unit = "/yr"; break; }
      if (txt.includes("day")) { unit = "/day"; break; }
      if (txt.includes("week") || txt.includes("wk")) { unit = "/wk"; break; }
      if (txt.includes("hour") || txt.includes("hr")) { unit = "/hr"; break; }
    }
    if (selects.length === 0 || unit === "/hr") {
      if (cellText.includes("year") || cellText.includes("/yr") || cellText.includes("annual")) unit = "/yr";
      else if (cellText.includes("day") || cellText.includes("/day")) unit = "/day";
      else if (cellText.includes("week") || cellText.includes("/wk")) unit = "/wk";
    }

    if (nums.length === 1 || nums[0].val === nums[nums.length - 1].val) {
      return `$${nums[0].text}${unit}`;
    }
    const low = nums[0].val <= nums[nums.length - 1].val ? nums[0] : nums[nums.length - 1];
    const high = nums[0].val <= nums[nums.length - 1].val ? nums[nums.length - 1] : nums[0];
    return `$${low.text}-$${high.text}${unit}`;
  }

  function findValueCell(labelEl) {
    let next = labelEl.nextElementSibling;
    for (let step = 0; step < 2 && next; step++) {
      const txt = norm(next.textContent).toLowerCase();
      const hasInteractive =
        next.querySelector("input, select, [role='combobox'], [role='button'], button, a, span") !== null;
      if (hasInteractive || !isArrowOrJunk(txt)) {
        if (txt && txt.endsWith(":") && !next.querySelector("input, select")) return null;
        return next;
      }
      next = next.nextElementSibling;
    }
    return null;
  }

  function detectTopBadgeMatch(patternRe, excludeRe) {
    const els = Array.from(
      document.querySelectorAll("select, input, button, a, span, div, td"),
    ).filter(isVisible);

    for (const el of els) {
      if (el.tagName === "SELECT") {
        const val = readSelectText(el);
        if (val && patternRe.test(val) && (!excludeRe || !excludeRe.test(val))) return val;
        continue;
      }
      if (el.tagName === "INPUT") {
        const t = (el.type || "text").toLowerCase();
        if (["hidden", "button", "submit", "checkbox", "radio"].includes(t)) continue;
        const val = stripArrows(el.value);
        if (val && patternRe.test(val) && (!excludeRe || !excludeRe.test(val))) return val;
        continue;
      }
      if (el.children.length > 2) continue;
      const txt = stripArrows(el.innerText || el.textContent);
      if (txt && txt.length <= 32 && patternRe.test(txt) && (!excludeRe || !excludeRe.test(txt))) {
        return txt;
      }
    }
    return "";
  }

  function collectClassicFormFields() {
    const out = {
      job_id: "",
      title: "",
      client_name: "",
      hiring_manager: "",
      city: "",
      state: "",
      bill_rate: "",
      pay_rate: "",
      work_model: "",
      contract_type: "",
      status: "",
    };

    const bodyText = document.body ? document.body.innerText || "" : "";
    const idMatch = bodyText.match(/JobDiva\s*#\s*([A-Za-z0-9-]+)/i);
    if (idMatch) out.job_id = idMatch[1].trim();

    const labelCells = Array.from(document.querySelectorAll("td, th"));
    for (const cell of labelCells) {
      if (cell.querySelector("table, tr, input, select")) continue;
      const label = stripArrows(cell.textContent).toLowerCase();
      if (!label || label.length > 35) continue;

      const valCell = findValueCell(cell);
      if (!valCell) continue;

      if (label === "title:" || label.startsWith("title:")) {
        if (!out.title) out.title = readCellControlValue(valCell);
      } else if (label.startsWith("optional ref") && !out.job_id) {
        out.job_id = readCellControlValue(valCell);
      } else if (label === "contact:" || label.startsWith("contact:")) {
        if (!out.hiring_manager) out.hiring_manager = readCellControlValue(valCell);
      } else if (label.startsWith("company")) {
        if (!out.client_name) out.client_name = readCellControlValue(valCell);
      } else if (label === "city" || label === "city:") {
        if (!out.city) out.city = readCellControlValue(valCell);
      } else if (label === "state" || label === "state:") {
        if (!out.state) out.state = extractStateFromCell(valCell);
      } else if (label.startsWith("onsite/remote")) {
        if (!out.work_model) out.work_model = readCellControlValue(valCell);
      } else if (label.startsWith("bill rate")) {
        const r = extractRateFromCell(valCell);
        if (r) out.bill_rate = r;
      } else if (label.startsWith("pay rate")) {
        const r = extractRateFromCell(valCell);
        if (r) out.pay_rate = r;
      }
    }

    // Native <select> scan first (highest confidence)
    const selects = Array.from(document.querySelectorAll("select")).filter(isVisible);
    for (const sel of selects) {
      const opts = Array.from(sel.options).map((o) => stripArrows(o.textContent).toLowerCase());
      const val = readSelectText(sel);
      if (
        !out.status &&
        opts.some((o) => o === "open") &&
        (opts.some((o) => o.includes("on hold")) || opts.some((o) => o === "closed" || o === "filled"))
      ) {
        out.status = val;
      }
      if (
        !out.contract_type &&
        opts.some((o) => o === "contract" || o.includes("right to hire")) &&
        opts.some((o) => o.includes("direct") || o.includes("full") || o.includes("perm") || o.includes("w2"))
      ) {
        out.contract_type = val;
      }
    }

    // Fallback for custom dropdown widgets in Classic UI (e.g. ON HOLD ▼, Contract ▼)
    if (!out.status) {
      out.status = detectTopBadgeMatch(
        /^(open|on hold|closed|filled|cancelled|canceled|reopened)$/i,
        /covered|focus/i,
      );
    }
    if (!out.contract_type) {
      out.contract_type = detectTopBadgeMatch(
        /^(contract|right to hire|contract-to-hire|contract to hire|direct hire|permanent|full time|full-time|w2)$/i,
        null,
      );
    }

    return out;
  }

  const fields = collectClassicFormFields();

  const stateClean = !isArrowOrJunk(fields.state) ? fields.state : "";
  const cityClean = !isArrowOrJunk(fields.city) ? fields.city : "";
  const location =
    cityClean && stateClean
      ? `${cityClean}, ${stateClean}`
      : cityClean || stateClean || "";

  return {
    ui_mode: "classic",
    job_id: fields.job_id || "",
    title: fields.title || "",
    client_name: fields.client_name || "",
    hiring_manager: fields.hiring_manager || "",
    location,
    work_model: fields.work_model || "",
    contract_type: fields.contract_type || "",
    bill_rate: fields.bill_rate || "",
    pay_rate: fields.pay_rate || "",
    status: fields.status || "",
  };
})();
