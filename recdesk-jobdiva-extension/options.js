const portEl = document.getElementById("port");
const tokenEl = document.getElementById("token");
const msgEl = document.getElementById("msg");

chrome.storage.local.get({ bridgePort: 47831, bridgeToken: "" }, (data) => {
  portEl.value = data.bridgePort;
  tokenEl.value = data.bridgeToken;
});

document.getElementById("save").addEventListener("click", async () => {
  const port = Number(portEl.value) || 47831;
  const token = tokenEl.value.trim();
  await chrome.storage.local.set({ bridgePort: port, bridgeToken: token });

  msgEl.textContent = "Testing connection...";
  msgEl.style.color = "#565149";

  try {
    const resp = await fetch(`http://127.0.0.1:${port}/health`, {
      headers: { "X-RecDesk-Token": token },
    });
    const json = await resp.json();
    if (resp.ok && json.ok) {
      msgEl.textContent = `Connected! RecDesk listening on 127.0.0.1:${port}`;
      msgEl.style.color = "#047857";
    } else {
      msgEl.textContent = json.error || `HTTP ${resp.status}`;
      msgEl.style.color = "#be123c";
    }
  } catch {
    msgEl.textContent = `Saved! Make sure RecDesk is open on 127.0.0.1:${port}.`;
    msgEl.style.color = "#92400e";
  }
});
