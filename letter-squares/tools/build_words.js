// Builds js/words.js from the npm package "word-list" (npm i word-list), plus the words below that it leaves out.
// Run: node tools/build_words.js path/to/word-list/words.txt
const fs = require('fs'), path = require('path');
const EXTRA = ('zen lol wifi emoji kombi sooky bruv vape vaped vapes vegan admin blog vlog vlogs meme memes hangi ' +
  'arse arses arsed arsey shit shits shite fuck fucks fucky cunt cunts bitch piss pissy crap craps cock cocks dick dicks prick tit tits titty twat twats wank wanks tosser turd turds poo poos poop poops bum bums fart farts boob boobs slut sluts whore bastard sex sexy porn porno penis anus balls willy pube pubes dildo spunk').split(' ');
const all = new Set(fs.readFileSync(process.argv[2], 'utf8').split(/\s+/)), before = new Set(all);
EXTRA.forEach(w => all.add(w));
const list = [...all].filter(w => /^[a-z]{3,5}$/.test(w)).sort();
fs.writeFileSync(path.join(__dirname, '../js/words.js'), '// Every accepted word of 3 to 5 letters. Built by tools/build_words.js.\nwindow.SQUARE_WORDS = "' + list.join(' ') + '";\n');
console.log(list.length, 'words; added', EXTRA.filter(w => !before.has(w) && w.length < 6).join(' '));
