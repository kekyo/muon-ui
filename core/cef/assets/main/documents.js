// muon - A multi-platform framework for building native applications with web technologies
// Copyright (c) Kouji Matsui. (@kekyo@mi.kekyo.net)
// Under MIT.
// https://github.com/kekyo/muon-ui

// The same editor runs in the desktop sample and Android test application.
window.addEventListener('DOMContentLoaded', () => {
  if (window.muon?.app?.watchState) {
    const status = document.createElement('output');
    status.id = 'application-state';
    document.querySelector('#app').append(status);
    void window.muon.app.watchState(({type, state}) => {
      status.textContent = type + ' · ' + state.visibleWindowCount + '/' + state.windowCount +
        ' visible · foreground ' + state.foreground + ' · active ' + state.active;
    });
  }
  if (window.muon?.services?.acquire) {
    const panel = document.createElement('details');
    panel.id = 'service-http';
    panel.innerHTML = `<summary>HTTP service</summary>
      <label>Service <input name="service" value="worker"></label>
      <label>URL <input name="url" type="url" value="https://example.org/"></label>
      <button type="button">GET</button><output></output>`;
    const output = panel.querySelector('output');
    const serviceId = () => panel.querySelector('[name=service]').value;
    const url = () => panel.querySelector('[name=url]').value;
    panel.querySelector('button').onclick = async () => {
      try {
        const worker = await window.muon.services.acquire(serviceId());
        try {
          output.textContent = await worker.call('describe', [
            JSON.stringify({url: url(), responseType: 'text'}), new Uint8Array()]);
        } finally { await worker.release(); }
      } catch (error) { output.textContent = String(error); }
    };
    const services = window.muon.services;
    if (services.requestHttpOrigin) {
      const confirm = document.createElement('button');
      confirm.textContent = 'Request origin';
      confirm.onclick = async () => {
        try {
          output.textContent = JSON.stringify(await services.requestHttpOrigin(serviceId(), new URL(url()).origin));
        } catch (error) { output.textContent = String(error); }
      };
      panel.append(confirm);
    }
    if (services.getApprovedHttpOrigins && services.revokeHttpOrigin) {
      const list = document.createElement('button');
      list.textContent = 'List approvals';
      list.onclick = async () => {
        try {
          const id = serviceId();
          const grants = await services.getApprovedHttpOrigins(id);
          output.textContent = grants.length ? '' : 'No user approvals';
          for (const grant of grants) {
            const item = document.createElement('button');
            item.textContent = 'Revoke ' + grant.origin + (grant.persistent ? ' (saved)' : ' (session)');
            item.onclick = async () => {
              try {
                await services.revokeHttpOrigin(id, grant.origin);
                list.click();
              } catch (error) { output.textContent = String(error); }
            };
            output.append(item);
          }
        } catch (error) { output.textContent = String(error); }
      };
      panel.append(list);
    }
    document.querySelector('#app').append(panel);
  }
  const api = window.muon?.documents;
  if (!api?.open) return;
  const section = document.createElement('details');
  section.id = 'document-editor';
  section.innerHTML = `
    <summary>Document editor</summary>
    <div class="actions"></div>
    <label>Documents <select></select></label>
    <label>Local path <input value="imported.txt" /></label>
    <label>UTF-8 text<textarea rows="6"></textarea></label>
    <output aria-live="polite"></output>`;
  document.querySelector('#app').append(section);
  const choices = section.querySelector('select');
  const path = section.querySelector('input');
  const text = section.querySelector('textarea');
  const status = section.querySelector('output');
  let documents = [];
  let copy;
  const current = () => documents[choices.selectedIndex];
  const show = async () => {
    const doc = current();
    text.value = '';
    text.readOnly = !doc?.writable;
    save.disabled = !doc?.writable;
    if (!doc) return;
    status.textContent = doc.name + ' · ' + (doc.size ?? '?') + ' bytes';
    if (doc.directory) return;
    if (doc.readable) text.value = new TextDecoder().decode(await doc.read());
  };
  const display = async items => {
    if (!items.length) {
      status.textContent = 'No documents selected';
      return;
    }
    for (const old of documents) await old.release();
    documents = items;
    choices.replaceChildren(...items.map(doc => new Option(doc.name)));
    choices.selectedIndex = 0;
    await show();
  };
  const run = async action => {
    try { await action(); }
    catch (error) { status.textContent = String(error); }
  };
  const button = (label, action) => {
    const item = document.createElement('button');
    item.type = 'button';
    item.textContent = label;
    item.onclick = () => run(action);
    section.querySelector('.actions').append(item);
    return item;
  };
  const transfer = async task => {
    if (copy) throw new Error('A transfer is already running');
    copy = new AbortController();
    try {
      const ok = await task({
        signal: copy.signal,
        overwrite: false,
        onProgress: p => { status.textContent = p.transferred + ' / ' + (p.total ?? '?'); },
      });
      status.textContent = ok === false ? 'Canceled' : 'Copied';
    } finally { copy = undefined; }
  };
  choices.onchange = () => run(show);
  button('Open', async () => display([await api.open()].filter(Boolean)));
  button('Open multiple', async () => display(await api.openMultiple()));
  button('Open directory', async () => {
    const folder = await api.openDirectory();
    if (!folder) return;
    try { await display(await folder.list()); }
    finally { await folder.release(); }
  });
  button('List children', async () => display(await current().list()));
  const save = button('Save original', async () => {
    await current().write(new TextEncoder().encode(text.value));
    status.textContent = 'Saved original';
  });
  save.disabled = true;
  if (window.muon.share?.getCapabilities) void run(async () => {
    if ((await window.muon.share.getCapabilities()).send.state !== 'supported') return;
    const share = async files => {
      const result = await window.muon.share.send({title: 'Document', text: text.value, files});
      status.textContent = result.status;
    };
    button('Share text', async () => share([]));
    button('Share local file', async () => share([path.value]));
  });
  const activation = window.muon.activation;
  if (activation?.watchEvents) {
    const requests = new Map();
    const receive = async event => {
      if (requests.has(event.eventId)) {
        for (const file of event.documents) await file.release();
        return;
      }
      section.open = true;
      requests.set(event.eventId, event);
      const item = button('Handle ' + event.type + ' ' + event.eventId, async () => {
        if (event.documents.length) await display(event.documents);
        if (event.url) status.textContent = event.url;
        if (event.type === 'share') status.textContent = [event.title,event.text].filter(Boolean).join(' · ');
        if (event.unavailable) status.textContent += ' · File unavailable, select again';
        await activation.acknowledgeEvent(event.eventId);
        item.remove();
      });
    };
    void run(async () => {
      await activation.watchEvents(event => run(() => receive(event)));
      for (const event of await activation.getPendingEvents()) await receive(event);
    });
  }
  if (window.muon.browser?.watchFileDrops) {
    void run(async () => {
      await window.muon.browser.watchFileDrops(({documents, x, y}) => run(async () => {
        section.open = true;
        await display(documents);
        status.textContent += ' · Dropped at ' + x + ', ' + y;
      }));
    });
  }
  button('Save copy', () => transfer(options => current().copyTo(path.value, options)));
  button('Import', () => transfer(options => api.importFile(path.value, options)));
  button('Export', () => transfer(options => api.exportFile(path.value, options)));
  button('Cancel transfer', () => copy?.abort());
  button('Capabilities', async () => { status.textContent = JSON.stringify(await api.getCapabilities()); });
});
