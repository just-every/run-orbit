/** How a search index lays out its words is SQLite's own, and a migration can have it tidied. The rows it searches are
 * compared like all others. For a layout table SQLite checks instead that the words in the index are those of its rows. */
const layout=/^((?:record|timeline)_search(?:_fields)?)_(?:data|idx|config)$/;
export async function searchLayoutHolds(db:D1Database,table:string){
 const index=layout.exec(table)?.[1];
 if(index)await db.prepare(`INSERT INTO ${index}(${index},rank) VALUES('integrity-check',1)`).run();
 return Boolean(index);
}
