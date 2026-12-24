// Query the local, explicitly enabled DevTools endpoint of the test application.
export const evaluate = async (port, expression) => {
  let page;
  try {
    const pages = await (
      await fetch("http://127.0.0.1:" + port + "/json/list", {
        signal: AbortSignal.timeout(3000),
      })
    ).json();
    page = pages.find((p) => p.type === "page");
  } catch {
    return;
  }
  if (!page) return;
  return await new Promise((resolve, reject) => {
    const socket = new WebSocket(page.webSocketDebuggerUrl);
    const timeout = setTimeout(() => {
      socket.close();
      resolve();
    }, 3000);
    socket.onopen = () =>
      socket.send(
        JSON.stringify({
          id: 1,
          method: "Runtime.evaluate",
          params: { expression, returnByValue: true },
        }),
      );
    socket.onerror = () => {
      clearTimeout(timeout);
      resolve();
    };
    socket.onmessage = (e) => {
      const data = JSON.parse(e.data);
      if (data.id !== 1) return;
      clearTimeout(timeout);
      socket.close();
      if (data.error || data.result.exceptionDetails)
        reject(Error(JSON.stringify(data)));
      else resolve(data.result.result.value);
    };
  });
};

// Click the same file checkbox and transfer buttons as a Files user.
export const useFiles = async (until, action) => {
  const port = 9133;
  const click = async (selector) =>
    await until(
      async () =>
        await evaluate(
          port,
          "(()=>{const e=document.querySelector(" +
            JSON.stringify(selector) +
            ");if(!e||e.disabled||e.closest('[inert]'))return false;e.click();return true;})()",
        ),
      120,
    );
  const remote = 'section[aria-label="Simulator Documents"] ';
  if (action === "Upload") {
    await click(
      'section[aria-label="This computer"] [aria-label="Select transfer.txt"]',
    );
    await until(
      async () =>
        await evaluate(
          port,
          "document.body.innerText.includes('Use Simulator to manage the app process.')",
        ),
      10,
    );
  } else {
    await click(remote + '[aria-label="Refresh"]');
    await click(remote + '[aria-label="Select returned.txt"]');
  }
  await click('[aria-label="' + action + '"]');
  await until(
    async () =>
      await evaluate(
        port,
        "document.body.innerText.includes('" + action + "ed 1 item')",
      ),
    30,
  );
};
