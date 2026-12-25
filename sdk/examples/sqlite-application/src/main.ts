import type {} from 'muon-ui';
import { open } from 'muon:sqlite';
import { acquire } from 'muon:services';

const form = document.querySelector('form')!;
const fields = document.querySelector('fieldset')!;
const input = document.querySelector('input')!;
const list = document.querySelector('ul')!;
const status = document.querySelector('output')!;
const controller = new AbortController();
const { signal } = controller;
window.addEventListener('pagehide', () => controller.abort(), { once: true });

const showNotes = async (db: MuonSqliteDatabase) => {
  list.replaceChildren();
  const sql = 'SELECT source, text FROM notes ORDER BY id DESC LIMIT 20';
  for await (const note of db.query<{ source: string; text: string }>(sql, [], {
    signal,
  })) {
    const item = document.createElement('li');
    item.textContent = note.source + ' — ' + note.text;
    list.append(item);
  }
};

const refresh = async (source?: string) => {
  fields.disabled = true;
  status.textContent = '';
  try {
    const db = await open('notes', { busyTimeoutMs: 2000, signal });
    try {
      if (source === 'service') {
        const writer = await acquire('writer');
        try {
          await writer.call('append', [input.value], { signal });
        } finally {
          await writer.release();
        }
      } else if (source === 'page') {
        await db.execute(
          'INSERT INTO notes(source, text) VALUES(?, ?)',
          ['page', input.value],
          { signal }
        );
      } else {
        await db.execute(
          'CREATE TABLE IF NOT EXISTS notes(id INTEGER PRIMARY KEY, source TEXT, text TEXT)'
        );
      }
      input.value = '';
      await showNotes(db);
    } finally {
      await db.close();
    }
  } catch (error) {
    status.textContent = String(error);
  } finally {
    fields.disabled = false;
  }
};

form.onsubmit = (event) => {
  event.preventDefault();
  void refresh(
    event.submitter instanceof HTMLButtonElement
      ? event.submitter.value
      : 'page'
  );
};
void refresh();
