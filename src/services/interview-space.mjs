import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import {createGuest,id} from '../store.mjs';
import {WRITING_KIND} from '../imports.mjs';
import {pairedReadingManifest} from '../../public/plugin-guide.js';
import {manifest} from '../manifest.mjs';
import {emptyRoom} from '../../public/room-scene.js';

const books = [
  {title:'卡拉马佐夫兄弟', author:'陀思妥耶夫斯基', chapter:'宗教大法官', note:'把宗教大法官的牢房与《狗镇》画在地上的门放在一起读。两部作品都可以从谁有权开门的问题切入。', source:'https://www.gutenberg.org/ebooks/28054'},
  {title:'审判', author:'弗兰茨·卡夫卡', chapter:'在教堂里', note:'在门前等了一辈子的人，最后才知道门只为他而开。要留意寓言里等待和许可的关系。'},
  {title:'到灯塔去', author:'弗吉尼亚·伍尔夫', chapter:'时间流逝', note:'离开房间多年后，人是谁似乎可以暂时搁下。空屋继续变化，窗、风和家具也成了叙述的一部分。'},
  {title:'一间自己的房间', author:'弗吉尼亚·伍尔夫', chapter:'第一章', note:'从图书馆入口看这本书。谁能进去阅读，写作的时间又要靠什么撑住？'},
];
const films = [
  {title:'狗镇', director:'拉斯·冯·提尔', year:2003, note:'地板上只有房屋的轮廓，镇民进门前却照样停步，伸手去开一扇看不见的门。', source:'https://www.festival-cannes.com/en/f/dogville/'},
  {title:'后窗', director:'阿尔弗雷德·希区柯克', year:1954, note:'一个人留在房间，邻居的窗子却像一格一格银幕。记下有哪些事只能从别人的窗里猜。'},
  {title:'东京物语', director:'小津安二郎', year:1953, note:'父母进城之后，子女把相聚的时间一再挪动。想回看几次进出门时，谁停下来送了一程。'},
  {title:'花样年华', director:'王家卫', year:2000, note:'下楼买面和走廊里的擦肩重复出现。试着区分哪些动作在重演，哪些只是后来想起时看上去相似。'},
];

// Only the isolated interview database calls this initializer. All identifiers
// and links are created in the visitor's own account in a single transaction.
export function createInterviewGuest({db, official, itemValues, addItem, reviews, questions, assignReading, rooms, root}) {
  const mime = {jpg:'image/jpeg', webp:'image/webp'};
  const cover = file => {
    const bytes = readFileSync(join(root,'public/assets',file));
    return 'data:'+mime[file.split('.').at(-1)]+';base64,'+bytes.toString('base64');
  };
  db.exec('BEGIN IMMEDIATE');
  try {
    const guest = createGuest(db);
    const owner = guest.id;
    const install = db.prepare('INSERT INTO plugins (owner,id,manifest,enabled) VALUES (?,?,?,1)');
    for (const {spec} of official) install.run(owner, spec.id, JSON.stringify(spec));
    const paired = manifest(pairedReadingManifest());
    install.run(owner, paired.id, JSON.stringify(paired));
    function add(record, image = null) {
      return addItem(owner, itemValues({bodyFormat:'markdown@1', visibility:'private', ...record}, null, owner), image);
    }
    const makeOrigin = db.prepare('INSERT INTO item_origins (owner,item,provider,kind,external_id,reading_context) VALUES (?,?,?,?,?,?)');
    const addViewing = db.prepare('INSERT INTO film_viewings (id,item,date,venue,edition,note) VALUES (?,?,?,?,?,?)');
    const bookPictures = ['interview/brothers.webp','interview/trial.webp','interview/lighthouse.webp','interview/room.webp'];
    const filmPictures = ['interview/dogville.webp','interview/rear-window.webp','interview/tokyo-story.webp','interview/in-the-mood.webp'];
    const bookEntries = books.map(({title,author,chapter,note,source}, index) => {
      const item = add({type:'liucang-books/book',title,fields:{author},source,status:'done'}, cover(bookPictures[index]));
      const writing = add({title:index === 0 ? '宗教大法官与《狗镇》' : chapter+' · 阅读札记',category:'阅读记录',body:note});
      makeOrigin.run(owner,writing,'liucang',WRITING_KIND,writing,JSON.stringify({kind:'thought',chapter,bookTitle:title}));
      assignReading(owner,writing,item);
      return [item,writing];
    });
    const filmEntries = films.map(({title,director,year,note,source}, index) => {
      const item = add({type:'liucang-films/film',title,fields:{director,'release-year':year},source,status:'done'}, cover(filmPictures[index]));
      addViewing.run(id(),item,'2026-12-06','','演示记录',note);
      return item;
    });
    const [[book,note]] = bookEntries;
    const [film] = filmEntries;
    const review = {type:'liucang-essays/essay',title:'一扇门的价钱',fields:{kind:'film-review'},reviewTarget:film,discussionTargets:[book,film],
      body:`《狗镇》的房子只在地板上画了轮廓，人走到门口，仍然伸手，开门，等人进来，再把门关好。起初这个动作有点可笑。等到格蕾丝需要有人收留她，那只握着空气的手忽然有了分量：门可以是画出来的，准谁进门的权力却是真的。\n\n手边材料：[宗教大法官一章的批注](/items/${note}) · [《狗镇》的开门镜头](/items/${film})`};
    const writing = add(review);
    reviews.sync(owner, writing, review);
    questions.sync(owner, writing, review);
    const scene = emptyRoom();
    const displayed = {books:bookEntries.map(([item])=>item),films:filmEntries.slice(0,3),notes:[writing]};
    for (const furniture of scene.furniture) furniture.items = displayed[furniture.kind] || [];
    rooms.save(owner,{revision:0,scene});
    db.exec('COMMIT');
    return guest;
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }
}
