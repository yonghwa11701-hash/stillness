// node build.js   Packs everything into one offline page: index.html, with an identical copy, stillness.html, for sharing as a file
const fs = require('fs'), read = f => fs.readFileSync(__dirname + '/' + f, 'utf8'), index = JSON.parse(read('voice/index.json')), voice = {}, lengths = {};
for (const k in index) { voice[k] = { mp3: fs.readFileSync(`${__dirname}/voice/${k}.mp3`).toString('base64') }; lengths[k] = index[k].seconds; }
let page = read('page.html');
const parts = { PLAN: read('plan.js'), SYNTH: read('synth.js'), VOICE: `const VOICE=${JSON.stringify(voice)},LENGTHS=${JSON.stringify(lengths)};`, APP: read('app.js') };
for (const k in parts) page = page.replace(`/*${k}*/`, () => parts[k]);
for (const f of ['index.html', 'stillness.html']) fs.writeFileSync(__dirname + '/' + f, page); console.log('index.html', (page.length / 1e6).toFixed(1), 'MB');
