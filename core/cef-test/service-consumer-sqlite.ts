// muon - A multi-platform framework for building native applications with web technologies
// Copyright (c) Kouji Matsui. (@kekyo@mi.kekyo.net)
// Under MIT.
// https://github.com/kekyo/muon-ui

/** Verify committed bytes in both directions, including the native C callback path. */
export const exerciseConsumerSqlite = `
  const db=await window.muon.sqlite.open('notes');
  try {
    await db.execute('CREATE TABLE IF NOT EXISTS notes(id INTEGER PRIMARY KEY, payload BLOB NOT NULL)');
    for (const [index,name] of ['native','quick','node'].entries()) {
      await db.execute('INSERT OR REPLACE INTO notes VALUES(?,?)',[1,new Uint8Array([0,index,255])]);
      const service=await api.acquire(name+'Sqlite');
      try {
        const value=await service.call('get',[]);
        if(Array.from(value).join(',')!=='0,'+index+',255') throw Error(name+' could not read page note');
        await service.call('set',[new Uint8Array([index,255,0])]);
        const row=await db.get('SELECT payload FROM notes WHERE id=?',[1]);
        if(Array.from(row.payload).join(',')!==index+',255,0') throw Error(name+' did not commit note');
      } finally { await service.release(); }
    }
    return true;
  } finally {await db.release();}
`;

/** Read the timestamp committed by the resident service while the UI was closed. */
export const readResidentCommit = `
  const db=await window.muon.sqlite.open('notes',{readOnly:true,integerMode:'number'});
  try {
    return (await db.get('SELECT at FROM progress WHERE id=1')).at;
  } finally {await db.release();}
`;
