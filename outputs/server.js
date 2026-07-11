const http = require('http');
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const os = require('os');

const root = __dirname;
const rooms = new Map();
const coinBank = new Map();
const accountSessions = new Map();
const accountFile = path.join(root, 'accounts.json');
const shopItems = [
  { id: 'haha', name: 'Haha Emote', type: 'emote', price: 200, image: 'images/emote-haha.png', description: 'Pop a laughing emote on every player screen for 3 seconds.' },
  { id: 'nameplate-cinnamoroll', name: 'Cinnamoroll Nameplate', type: 'nameplate', price: 300, image: 'images/nameplate-cinnamoroll.png', color: '#1e8bd2', className: 'cinnamoroll', description: 'Show your name on a blue Cinnamoroll badge.' },
  { id: 'nameplate-pompompurin', name: 'Pompompurin Nameplate', type: 'nameplate', price: 300, image: 'images/nameplate-pompompurin.png', color: '#884713', className: 'pompompurin', description: 'Show your name on a yellow Pompompurin badge.' },
  { id: 'nameplate-hello-kitty', name: 'Hello Kitty Nameplate', type: 'nameplate', price: 300, image: 'images/nameplate-hello-kitty.png', color: '#ff4f9a', className: 'hello-kitty', description: 'Show your name on a pink Hello Kitty badge.' },
  { id: 'nameplate-my-melody', name: 'My Melody Nameplate', type: 'nameplate', price: 300, image: 'images/nameplate-my-melody.png', color: '#ff4f9a', className: 'my-melody', description: 'Show your name on a pink My Melody badge.' },
  { id: 'cosmetic-neon-led', name: 'Neon LED Body Cosmetic', type: 'cosmetic', price: 500, image: 'videos/neon-led-cosmetic.mp4', description: 'Moving neon border around your whole player box during the match.' },
  { id: 'cosmetic-sakura-wallpaper', name: 'Sakura Wallpaper', type: 'cosmetic', price: 500, image: 'images/sakura-wallpaper.png', description: 'Cherry blossom wallpaper behind your whole player box during the match.' },
  { id: 'perk-cartoon-vector', name: 'Cartoon Vector', type: 'perk', price: 300, image: 'images/cartoon-vector-heart.png', description: 'Change your normal organ cards to the Cartoon Vector design.' },
  { id: 'skin-organ-thief', name: 'Organ Thief Skin', type: 'skin', price: 500, image: 'images/organ-thief-card-skin.png', popupImage: 'images/organ-thief-body-popup.png', description: 'Replaces your Organ Thief card art and flashes the thief effect over the target body box for 4 seconds.' }
];
const redeemCodes = {
  FAMILY100: { coins: 100, label: 'Family bonus' },
  BODY500: { coins: 500, label: 'Body Battle bonus' },
  GIFT500: { coins: 500, label: '500 coin gift' }
};
const colors = ['red', 'blue', 'green', 'yellow'];
const TURN_MS = 60000;
const VICTORY_MS = 15000;
const REMATCH_MS = 30000;

function loadAccounts() {
  try { return JSON.parse(fs.readFileSync(accountFile, 'utf8')); }
  catch { return { accounts: {} }; }
}
const accountDb = loadAccounts();
function saveAccounts() {
  try { fs.writeFileSync(accountFile, JSON.stringify(accountDb, null, 2)); } catch {}
}
function normalizeEmail(email) {
  return String(email || '').trim().toLowerCase();
}
function accountIdFor(email) {
  return 'acct_' + crypto.createHash('sha256').update(email).digest('hex').slice(0, 24);
}
function hashPin(pin, salt) {
  return crypto.createHash('sha256').update(salt + ':' + pin).digest('hex');
}
function mergeAccountBackup(account, backup) {
  if (!backup || backup.playerId !== account.id) return;
  const validItems = new Set(shopItems.map(item => item.id));
  account.owned = Array.from(new Set([...(account.owned || []), ...((backup.owned || []).filter(id => validItems.has(id)))]));
  account.equippedEmotes = Array.from(new Set([...(account.equippedEmotes || []), ...((backup.equippedEmotes || []).filter(id => account.owned.includes(id)))])).slice(0, 5);
  account.equippedNameplate = account.owned.includes(backup.equippedNameplate) ? backup.equippedNameplate : account.equippedNameplate;
  account.equippedCosmetic = account.owned.includes(backup.equippedCosmetic) ? backup.equippedCosmetic : account.equippedCosmetic;
  account.equippedPerk = account.owned.includes(backup.equippedPerk) ? backup.equippedPerk : account.equippedPerk;
  account.equippedSkin = account.owned.includes(backup.equippedSkin) ? backup.equippedSkin : account.equippedSkin;
  account.coins = Math.max(account.coins || 0, Number(backup.coins) || 0);
}
function requireAccount(token) {
  const id = accountSessions.get(token);
  if (!id || !accountDb.accounts[id]) throw Error('Please sign in first.');
  const account = accountDb.accounts[id];
  account.owned = account.owned || [];
  account.equippedEmotes = account.equippedEmotes || [];
  account.equippedNameplate = account.equippedNameplate || '';
  account.equippedCosmetic = account.equippedCosmetic || '';
  account.equippedPerk = account.equippedPerk || '';
  account.equippedSkin = account.equippedSkin || '';
  account.redeemedCodes = account.redeemedCodes || [];
  return accountDb.accounts[id];
}
function savePlayerCoins(id, coins) {
  coinBank.set(id, coins);
  if (accountDb.accounts[id]) {
    accountDb.accounts[id].coins = coins;
    saveAccounts();
  }
}
function signInAccount(email, pin, name, backup) {
  email = normalizeEmail(email);
  pin = String(pin || '').trim();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw Error('Enter a valid email.');
  if (!/^\d{4}$/.test(pin)) throw Error('PIN must be exactly 4 numbers.');
  const id = accountIdFor(email);
  let account = accountDb.accounts[id];
  if (!account) {
    const salt = crypto.randomBytes(12).toString('hex');
    account = accountDb.accounts[id] = {
      id,
      email,
      name: String(name || email.split('@')[0]).trim() || email.split('@')[0],
      salt,
      pinHash: hashPin(pin, salt),
      coins: 0,
      owned: [],
      equippedEmotes: [],
      equippedNameplate: '',
      equippedCosmetic: '',
      equippedPerk: '',
      equippedSkin: '',
      redeemedCodes: []
    };
    saveAccounts();
  } else if (account.pinHash !== hashPin(pin, account.salt)) {
    throw Error('Wrong PIN for this email.');
  } else if (name && String(name).trim()) {
    account.name = String(name).trim();
    saveAccounts();
  }
  mergeAccountBackup(account, backup);
  saveAccounts();
  coinBank.set(id, account.coins || 0);
  const token = crypto.randomBytes(24).toString('hex');
  accountSessions.set(token, id);
  return { accountToken: token, playerId: id, name: account.name, coins: account.coins || 0, owned: account.owned || [], equippedEmotes: account.equippedEmotes || [], equippedNameplate: account.equippedNameplate || '', equippedCosmetic: account.equippedCosmetic || '', equippedPerk: account.equippedPerk || '', equippedSkin: account.equippedSkin || '' };
}
function shopState(account) {
  account.owned = account.owned || [];
  account.equippedEmotes = account.equippedEmotes || [];
  account.equippedNameplate = account.equippedNameplate || '';
  account.equippedCosmetic = account.equippedCosmetic || '';
  account.equippedPerk = account.equippedPerk || '';
  account.equippedSkin = account.equippedSkin || '';
  account.redeemedCodes = account.redeemedCodes || [];
  return { playerId: account.id, coins: account.coins || 0, owned: account.owned, equippedEmotes: account.equippedEmotes, equippedNameplate: account.equippedNameplate, equippedCosmetic: account.equippedCosmetic, equippedPerk: account.equippedPerk, equippedSkin: account.equippedSkin, redeemedCodes: account.redeemedCodes, emoteReadyAt: account.emoteReadyAt || 0, items: shopItems };
}
function redeemCode(token, code) {
  const account = requireAccount(token);
  const clean = String(code || '').trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '');
  if (!clean) throw Error('Enter a redeem code.');
  const reward = redeemCodes[clean];
  if (!reward) throw Error('This redeem code is not valid.');
  account.redeemedCodes = account.redeemedCodes || [];
  if (account.redeemedCodes.includes(clean)) throw Error('You already used this code.');
  account.redeemedCodes.push(clean);
  account.coins = (account.coins || 0) + reward.coins;
  savePlayerCoins(account.id, account.coins);
  rooms.forEach(r => r.players.forEach(p => { if (p.id === account.id) p.coins = account.coins; }));
  saveAccounts();
  return Object.assign(shopState(account), { redeemed: { code: clean, coins: reward.coins, label: reward.label || clean } });
}
function buyShopItem(token, itemId) {
  const account = requireAccount(token);
  const item = shopItems.find(x => x.id === itemId);
  if (!item) throw Error('Shop item not found.');
  account.owned = account.owned || [];
  if (account.owned.includes(item.id)) throw Error('You already own this item.');
  if ((account.coins || 0) < item.price) throw Error('Not enough coins.');
  account.coins = (account.coins || 0) - item.price;
  account.owned.push(item.id);
  savePlayerCoins(account.id, account.coins);
  rooms.forEach(r => r.players.forEach(p => { if (p.id === account.id) p.coins = account.coins; }));
  saveAccounts();
  return shopState(account);
}
function equipEmote(token, itemId) {
  const account = requireAccount(token);
  const item = shopItems.find(x => x.id === itemId && x.type === 'emote');
  if (!item) throw Error('Emote not found.');
  if (!(account.owned || []).includes(item.id)) throw Error('Buy this emote first.');
  account.equippedEmotes = account.equippedEmotes || [];
  if (account.equippedEmotes.includes(item.id)) return shopState(account);
  if (account.equippedEmotes.length >= 5) throw Error('You can equip up to 5 emotes.');
  account.equippedEmotes.push(item.id);
  saveAccounts();
  return shopState(account);
}
function unequipEmote(token, itemId) {
  const account = requireAccount(token);
  account.equippedEmotes = (account.equippedEmotes || []).filter(id => id !== itemId);
  saveAccounts();
  return shopState(account);
}
function equipNameplate(token, itemId) {
  const account = requireAccount(token);
  const item = shopItems.find(x => x.id === itemId && x.type === 'nameplate');
  if (!item) throw Error('Nameplate not found.');
  if (!(account.owned || []).includes(item.id)) throw Error('Buy this nameplate first.');
  account.equippedNameplate = item.id;
  rooms.forEach(r => r.players.forEach(p => { if (p.id === account.id) p.nameplate = item.id; }));
  saveAccounts();
  return shopState(account);
}
function unequipNameplate(token) {
  const account = requireAccount(token);
  account.equippedNameplate = '';
  rooms.forEach(r => r.players.forEach(p => { if (p.id === account.id) p.nameplate = ''; }));
  saveAccounts();
  return shopState(account);
}
function equipCosmetic(token, itemId) {
  const account = requireAccount(token);
  const item = shopItems.find(x => x.id === itemId && x.type === 'cosmetic');
  if (!item) throw Error('Cosmetic not found.');
  if (!(account.owned || []).includes(item.id)) throw Error('Buy this cosmetic first.');
  account.equippedCosmetic = item.id;
  rooms.forEach(r => r.players.forEach(p => { if (p.id === account.id) p.cosmetic = item.id; }));
  saveAccounts();
  return shopState(account);
}
function unequipCosmetic(token) {
  const account = requireAccount(token);
  account.equippedCosmetic = '';
  rooms.forEach(r => r.players.forEach(p => { if (p.id === account.id) p.cosmetic = ''; }));
  saveAccounts();
  return shopState(account);
}
function equipPerk(token, itemId) {
  const account = requireAccount(token);
  const item = shopItems.find(x => x.id === itemId && x.type === 'perk');
  if (!item) throw Error('Perk not found.');
  if (!(account.owned || []).includes(item.id)) throw Error('Buy this perk first.');
  account.equippedPerk = item.id;
  rooms.forEach(r => r.players.forEach(p => { if (p.id === account.id) p.perk = item.id; }));
  saveAccounts();
  return shopState(account);
}
function unequipPerk(token) {
  const account = requireAccount(token);
  account.equippedPerk = '';
  rooms.forEach(r => r.players.forEach(p => { if (p.id === account.id) p.perk = ''; }));
  saveAccounts();
  return shopState(account);
}
function equipSkin(token, itemId) {
  const account = requireAccount(token);
  const item = shopItems.find(x => x.id === itemId && x.type === 'skin');
  if (!item) throw Error('Skin not found.');
  if (!(account.owned || []).includes(item.id)) throw Error('Buy this skin first.');
  account.equippedSkin = item.id;
  rooms.forEach(r => r.players.forEach(p => { if (p.id === account.id) p.skin = item.id; }));
  saveAccounts();
  return shopState(account);
}
function unequipSkin(token) {
  const account = requireAccount(token);
  account.equippedSkin = '';
  rooms.forEach(r => r.players.forEach(p => { if (p.id === account.id) p.skin = ''; }));
  saveAccounts();
  return shopState(account);
}
function useEmote(r, p, token, itemId) {
  const account = requireAccount(token);
  const item = shopItems.find(x => x.id === itemId && x.type === 'emote');
  if (!item) throw Error('Emote not found.');
  if (!(account.owned || []).includes(item.id)) throw Error('Buy this emote first.');
  if (!(account.equippedEmotes || []).includes(item.id)) throw Error('Equip this emote first.');
  const now = Date.now();
  if ((account.emoteReadyAt || 0) > now) throw Error('Emote cooldown: ' + Math.ceil((account.emoteReadyAt - now) / 1000) + 's left.');
  account.emoteReadyAt = now + 10000;
  saveAccounts();
  r.emote = { id: item.id, name: item.name, image: item.image, playerName: p.name, expires: Date.now() + 3000 };
  r.log.unshift(p.name + ' uses ' + item.name + '.');
}

function codeRoom() {
  let c;
  do c = Math.random().toString(36).slice(2, 6).toUpperCase();
  while (rooms.has(c));
  return c;
}
function shuffle(a) { return [...a].sort(() => Math.random() - 0.5); }
function makeDeck() {
  let d = [], id = 0;
  const add = (type, color, sub) => d.push({ id: ++id, type, color, sub });
  for (const c of colors) {
    for (let i = 0; i < 6; i++) add('organ', c);
    for (let i = 0; i < 4; i++) add('virus', c);
    for (let i = 0; i < 2; i++) add('evolvedVirus', c);
    for (let i = 0; i < 4; i++) add('medicine', c);
    add('evolved', c);
  }
  add('organ', 'wild');
  add('organ', 'bionic');
  add('organ', 'mutant');
  add('virus', 'wild');
  add('evolvedVirus', 'wild');
  for (let i = 0; i < 4; i++) add('medicine', 'wild');
  for (let i = 0; i < 3; i++) add('evolved', 'wild');
  const treatmentCounts = {
    steal: 3,
    swap: 3,
    spread: 2,
    gloves: 1,
    mistake: 4,
    overtime: 2,
    hazmat: 4,
    quarantine: 4,
    second: 2,
    phantom: 1,
    spin: 1,
    freeze: 2,
    nomedic: 2,
    steal_yellow: 1,
    steal_blue: 1,
    steal_red: 1,
    steal_green: 1,
    mix1: 1,
    mix2: 1
  };
  Object.entries(treatmentCounts).forEach(([t, count]) => {
    for (let i = 0; i < count; i++) add('treatment', 'wild', t);
  });
  add('treatment', 'wild', 'final');
  add('treatment', 'wild', 'error');
  for (let i = 0; i < 2; i++) add('treatment', 'wild', 'trick');
  let trickCount = 0;
  d = d.filter(c => {
    if (c.type !== 'treatment' || c.sub !== 'trick') return true;
    trickCount++;
    return trickCount <= 2;
  });
  return shuffle(d);
}
function resetTimer(r) { r.turnDeadline = Date.now() + TURN_MS; }
function draw(r) {
  if (!r.deck.length && r.discard.length) {
    r.deck = shuffle(r.discard);
    r.discard = [];
    r.log.unshift('Discard pile reshuffled into the deck.');
  }
  return r.deck.pop() || null;
}
function drawTo(r, p, n) {
  while (p.hand.length < n && (r.deck.length || r.discard.length)) {
    const c = draw(r);
    if (!c) break;
    p.hand.push(c);
  }
}
function drawForTurnStart(r, p) { if (p.hazmatPenalty) return; drawTo(r, p, 3); }
function discard(r, c) { if (c) { delete c.lockedColor; r.discard.push(c); } }
function clone(x) { return JSON.parse(JSON.stringify(x)); }
function resetPlayerForRound(p) {
  p.hand = [];
  p.body = [];
  p.trick = 0;
  p.freezeSkip = 0;
  p.extraPlays = 0;
  p.overtimeStarting = false;
  p.secondOpinionAction = false;
  p.hazmatPenalty = false;
  p.latexSkip = false;
}
function snapshot(r) {
  return {
    players: clone(r.players),
    deck: clone(r.deck),
    discard: clone(r.discard),
    quarantine: clone(r.quarantine),
    turn: r.turn,
    turnDeadline: r.turnDeadline,
    winner: r.winner
  };
}
function restoreSnapshot(r, snap) {
  r.players = snap.players;
  r.deck = snap.deck;
  r.discard = snap.discard;
  r.quarantine = snap.quarantine;
  r.turn = snap.turn;
  r.turnDeadline = snap.turnDeadline;
  r.winner = snap.winner;
  r.pending = null;
}
function orgColor(o) { return o.lockedColor || (o.card.color === 'wild' ? null : o.card.color); }
function cardColor(c) { return c.lockedColor || c.color; }
function removeHand(p, id) { const i = p.hand.findIndex(c => c.id === id); return i < 0 ? null : p.hand.splice(i, 1)[0]; }
function removeSub(p, sub) { const i = p.hand.findIndex(c => c.type === 'treatment' && c.sub === sub); return i < 0 ? null : p.hand.splice(i, 1)[0]; }
function hasSub(p, sub) { return p.hand.some(c => c.type === 'treatment' && c.sub === sub); }
function isVirus(c) { return c && (c.type === 'virus' || c.type === 'evolvedVirus'); }
function isMedicine(c) { return c && (c.type === 'medicine' || c.type === 'evolved'); }
function isMix(c) { return c && c.type === 'treatment' && (c.sub === 'mix1' || c.sub === 'mix2'); }
function mixMode(card, target) { return target && (target.mode === 'virus' || target.mode === 'medicine') ? target.mode : card && card.mixMode; }
function affectedOrgan(o) { return !!(o && (o.virus || o.meds > 0)); }
function isFrozen(p) { return !!(p && p.freezeSkip > 0); }
function colorLabel(c) { return { red: 'Red', blue: 'Blue', green: 'Green', yellow: 'Yellow', wild: 'Wild', mutant: 'Mutant' }[c] || 'Wild'; }
function ownsOrganColor(p, color, exceptOrgan) {
  return !!color && color !== 'wild' && p.body.some(o => o !== exceptOrgan && orgColor(o) === color);
}
function missingOrganColors(p, exceptOrgan) {
  const owned = new Set(p.body.filter(o => o !== exceptOrgan).map(orgColor).filter(Boolean));
  return colors.filter(c => !owned.has(c));
}
function duplicateWildLock(p, o, card) {
  const cc = cardColor(card);
  return o && o.card.color === 'wild' && !o.lockedColor && cc !== 'wild' && ownsOrganColor(p, cc, o);
}
function wildLockColor(p, o, card) {
  const cc = cardColor(card);
  if (cc !== 'wild') return cc;
  if (o.card.color === 'mutant') return 'wild';
  return orgColor(o) || (o.flexibleColors && o.flexibleColors[0]) || missingOrganColors(p, o)[0] || colors[0];
}
function swapWouldDuplicate(a, b, ownOrgan, otherOrgan) {
  return ownsOrganColor(a, orgColor(otherOrgan), ownOrgan) || ownsOrganColor(b, orgColor(ownOrgan), otherOrgan);
}
function rebalanceWildMedicine(p) {
  if (!p || !p.body) return;
  const flexible = p.body.filter(o => o.card.color === 'wild' && o.flexibleWildMedicine && !o.virus);
  const fixed = new Set(p.body.filter(o => !flexible.includes(o)).map(orgColor).filter(Boolean));
  for (const o of flexible) {
    o.flexibleColors = colors.filter(c => !fixed.has(c));
    o.lockedColor = o.flexibleColors.length === 1 ? o.flexibleColors[0] : null;
    if (o.lockedColor) fixed.add(o.lockedColor);
  }
}
function organDisplayName(o) {
  if (o.card.color === 'wild' && o.flexibleWildMedicine && o.flexibleColors && o.flexibleColors.length > 1) return 'Wild Organ (' + o.flexibleColors.map(colorLabel).join('/') + ')';
  if (o.card.color === 'wild' && o.lockedColor) return 'Wild Organ (' + colorLabel(o.lockedColor) + ')';
  const c = orgColor(o) || o.card.color;
  return { red: 'Heart', blue: 'Brain', green: 'Stomach', yellow: 'Bone', wild: 'Wild Organ', bionic: 'Bionic Organ', mutant: 'Mutant Organ' }[c] || 'Wild Organ';
}
function organStatus(o) {
  return o.virus ? 'Infected: ' + (o.virus.type === 'evolvedVirus' ? 'Evolved ' : '') + (cardColor(o.virus) || 'wild') + ' virus'
    : o.meds >= 2 ? 'Immune' : o.meds ? 'Vaccinated' : 'Healthy';
}
function cardLabel(c) {
  if (!c) return 'a card';
  if (c.type === 'treatment') return { steal: 'Organ Thief', swap: 'Transplant', spread: 'Contagion', gloves: 'Latex Gloves', mistake: 'Alien Transplant', overtime: 'Overtime', hazmat: 'Hazmat Suit', quarantine: 'Quarantine', final: 'Final Decision', error: 'Medical Error', trick: 'Trick or Treat', second: 'Second Opinion', phantom: 'Phantom', spin: 'Spin Around', freeze: 'Freeze', nomedic: 'No Medic', steal_yellow: 'Yellow Stealer', steal_blue: 'Blue Stealer', steal_red: 'Red Stealer', steal_green: 'Green Stealer', mix1: 'Failed Experiment', mix2: 'Failed Experiment' }[c.sub] || 'Treatment';
  if (c.type === 'evolvedVirus') return (c.color === 'wild' ? 'Wild' : c.color) + ' Evolved Virus';
  if (c.type === 'virus') return (c.color === 'wild' ? 'Wild' : c.color) + ' Virus';
  if (c.type === 'evolved') return (c.color === 'wild' ? 'Wild' : c.color) + ' Evolved Medicine';
  if (c.type === 'medicine') return (c.color === 'wild' ? 'Wild' : c.color) + ' Medicine';
  return c.type;
}
function stealerColor(card) {
  const m = /^steal_(red|blue|green|yellow)$/.exec(card && card.sub || '');
  return m ? m[1] : null;
}
function cardMatchesOrgan(c, o) {
  if (o.card.color === 'bionic' && (isVirus(c) || isMedicine(c))) return false;
  if (o.card.color === 'mutant' && (isVirus(c) || isMedicine(c))) return c.color === 'wild' && !c.lockedColor;
  const cc = cardColor(c), oc = orgColor(o);
  if (o.card.color === 'wild' && o.flexibleWildMedicine && o.flexibleColors && o.flexibleColors.length) {
    if (cc === 'wild') return true;
    return o.flexibleColors.includes(cc);
  }
  if (oc) {
    if (isVirus(c) && o.card.color === 'wild' && o.lockedByMedicine) return cc === oc;
    return cc === 'wild' || cc === oc;
  }
  return true;
}
function canTarget(r, actor, card, target, blockedIds = []) {
  if (!target) return false;
  const blocked = new Set(blockedIds || []);
  if (target.kind === 'player') {
    const tp = r.players[target.player];
    if (!tp || tp === actor || blocked.has(tp.id)) return false;
    if (isFrozen(tp) && !(card && card.type === 'treatment' && card.sub === 'freeze')) return false;
    if (card && card.type === 'treatment' && card.sub === 'trick' && tp.trick) return false;
    return true;
  }
  if (target.kind === 'organPair') {
    if (!card || card.type !== 'treatment' || !['mistake', 'swap'].includes(card.sub)) return false;
    const tp = r.players[target.player];
    if (!tp || tp === actor || blocked.has(tp.id)) return false;
    if (isFrozen(tp)) return false;
    const own = actor.body[target.ownOrgan], other = tp.body[target.organ];
    if (!own || !other) return false;
    if (swapWouldDuplicate(actor, tp, own, other)) return false;
    if (card.sub === 'swap' && ((own.meds >= 2 && own.card.color !== 'mutant') || (other.meds >= 2 && other.card.color !== 'mutant'))) return false;
    return true;
  }
  if (target.kind === 'virusMove') {
    if (!card || card.type !== 'treatment' || card.sub !== 'spread') return false;
    const sp = r.players[target.sourcePlayer], dp = r.players[target.player];
    if (!sp || !dp || sp !== actor || dp === actor || sp === dp || blocked.has(dp.id)) return false;
    if (isFrozen(sp) || isFrozen(dp)) return false;
    rebalanceWildMedicine(sp);
    rebalanceWildMedicine(dp);
    const source = sp.body[target.sourceOrgan], dest = dp.body[target.organ];
    if (!source || !source.virus || !dest) return false;
    if (dest.card.color === 'bionic' || dest.virus || dest.meds > 0) return false;
    return cardMatchesOrgan(source.virus, dest) && !duplicateWildLock(dp, dest, source.virus);
  }
  if (target.kind === 'direction') {
    return !!card && card.type === 'treatment' && card.sub === 'spin'
      && r.players.length > 1 && ['left', 'right'].includes(target.direction);
  }
  if (target.kind !== 'organ') return false;
  const tp = r.players[target.player];
  rebalanceWildMedicine(tp);
  const o = tp && tp.body[target.organ];
  if (!tp || !o || blocked.has(tp.id)) return false;
  if (isFrozen(tp)) return false;
  if (card.type === 'organ' && card.color === 'mutant') return tp === actor;
  if (isMix(card)) {
    const mode = mixMode(card, target);
    const virtual = { type: mode === 'virus' ? 'virus' : 'medicine', color: 'wild' };
    if (!mode || o.card.color === 'bionic' || !affectedOrgan(o) || o.meds >= 2 || !cardMatchesOrgan(virtual, o)) return false;
    if (mode === 'medicine') {
      if (tp !== actor && (!actor.trick || tp.trick)) return false;
      if (o.virus && o.virus.type === 'evolvedVirus') return false;
    }
    return true;
  }
  if (isVirus(card)) return tp !== actor && o.meds < 2 && cardMatchesOrgan(card, o) && !duplicateWildLock(tp, o, card);
  if (isMedicine(card)) {
    if (o.meds >= 2 || (tp !== actor && !actor.trick) || !cardMatchesOrgan(card, o)) return false;
    if (tp !== actor && actor.trick && tp.trick) return false;
    if (card.type === 'medicine' && o.virus && o.virus.type === 'evolvedVirus') return false;
    if (duplicateWildLock(tp, o, card)) return false;
    return true;
  }
  if (card.type === 'treatment') {
    const sc = stealerColor(card);
    if (card.sub === 'steal') return tp !== actor && o.meds < 2 && !ownsOrganColor(actor, orgColor(o));
    if (sc) return tp !== actor && orgColor(o) === sc && !ownsOrganColor(actor, sc);
    if (card.sub === 'quarantine') return !!o.virus && (tp === actor || (actor.trick && !tp.trick));
    if (card.sub === 'nomedic') return tp !== actor && o.meds > 0;
  }
  return true;
}
function targets(r, p, card, blockedIds = []) {
  const out = [];
  const blocked = new Set(blockedIds || []);
  r.players.forEach(rebalanceWildMedicine);
  if (card.type === 'organ' && card.color === 'mutant') {
    p.body.forEach((o, oi) => out.push({ kind: 'organ', player: r.players.indexOf(p), organ: oi, label: 'Replace your ' + organDisplayName(o), status: organStatus(o), organCard: o.card, virusCard: o.virus }));
  }
  if (['virus', 'evolvedVirus', 'medicine', 'evolved'].includes(card.type)) {
    r.players.forEach((pl, pi) => pl.body.forEach((o, oi) => {
      if (blocked.has(pl.id)) return;
      if (isFrozen(pl)) return;
      if (o.card.color === 'bionic') return;
      if (isVirus(card) && pl === p) return;
      if (isVirus(card) && o.meds >= 2) return;
      if (isMedicine(card) && o.meds >= 2) return;
      if (isMedicine(card) && pl !== p && (!p.trick || pl.trick)) return;
      if (!cardMatchesOrgan(card, o)) return;
      if (card.type === 'medicine' && o.virus && o.virus.type === 'evolvedVirus') return;
      if ((isVirus(card) || isMedicine(card)) && duplicateWildLock(pl, o, card)) return;
      out.push({ kind: 'organ', player: pi, organ: oi, label: pl.name + ': ' + organDisplayName(o), status: organStatus(o), organCard: o.card, virusCard: o.virus });
    }));
  }
  if (card.type === 'treatment') {
    const sc = stealerColor(card);
    if (isMix(card)) {
      const mode = card.mixMode || 'virus';
      const virtual = { type: mode === 'virus' ? 'virus' : 'medicine', color: 'wild' };
      r.players.forEach((pl, pi) => pl.body.forEach((o, oi) => {
        if (blocked.has(pl.id) || isFrozen(pl) || o.card.color === 'bionic' || !affectedOrgan(o) || o.meds >= 2) return;
        if (mode === 'medicine' && pl !== p && (!p.trick || pl.trick)) return;
        if (mode === 'medicine' && o.virus && o.virus.type === 'evolvedVirus') return;
        if (!cardMatchesOrgan(virtual, o)) return;
        out.push({ kind: 'organ', mode, player: pi, organ: oi, label: pl.name + ': ' + organDisplayName(o), status: organStatus(o), organCard: o.card, virusCard: o.virus });
      }));
    } else
    if (card.sub === 'nomedic') {
      r.players.forEach((pl, pi) => {
        if (pl === p) return;
        if (blocked.has(pl.id) || isFrozen(pl)) return;
        pl.body.forEach((o, oi) => {
          if (o.meds <= 0) return;
          out.push({ kind: 'organ', player: pi, organ: oi, label: pl.name + ': ' + organDisplayName(o), status: organStatus(o), organCard: o.card, virusCard: o.virus });
        });
      });
    } else
    if (['steal', 'quarantine'].includes(card.sub) || sc) {
      r.players.forEach((pl, pi) => {
        if ((pl === p && card.sub !== 'quarantine') || blocked.has(pl.id)) return;
        if (isFrozen(pl)) return;
        if (card.sub === 'quarantine' && pl !== p && (!p.trick || pl.trick)) return;
        pl.body.forEach((o, oi) => {
          if (card.sub === 'steal' && o.meds >= 2) return;
          if (card.sub === 'steal' && ownsOrganColor(p, orgColor(o))) return;
          if (sc && (orgColor(o) !== sc || ownsOrganColor(p, sc))) return;
          if (card.sub === 'quarantine' && !o.virus) return;
          out.push({ kind: 'organ', player: pi, organ: oi, label: pl.name + ': ' + organDisplayName(o), status: organStatus(o), organCard: o.card, virusCard: o.virus });
        });
      });
    } else if (['mistake', 'swap'].includes(card.sub)) {
      p.body.forEach((own, ownIndex) => {
        if (card.sub === 'swap' && own.meds >= 2 && own.card.color !== 'mutant') return;
        r.players.forEach((pl, pi) => {
          if (pl === p || blocked.has(pl.id)) return;
          if (isFrozen(pl)) return;
          pl.body.forEach((o, oi) => {
            if (swapWouldDuplicate(p, pl, own, o)) return;
            if (card.sub === 'swap' && o.meds >= 2 && o.card.color !== 'mutant') return;
            out.push({
              kind: 'organPair',
              player: pi,
              organ: oi,
              ownOrgan: ownIndex,
              label: 'Your ' + organDisplayName(own) + ' <-> ' + pl.name + ': ' + organDisplayName(o),
              status: organStatus(o),
              organCard: o.card,
              virusCard: o.virus
            });
          });
        });
      });
    } else if (card.sub === 'spread') {
      r.players.forEach((sp, spi) => sp.body.forEach((source, sourceIndex) => {
        if (sp !== actor) return;
        if (isFrozen(sp)) return;
        if (!source.virus) return;
        r.players.forEach((dp, dpi) => {
          if (dp === actor || sp === dp || blocked.has(dp.id)) return;
          if (isFrozen(dp)) return;
          dp.body.forEach((dest, destIndex) => {
            if (dest.card.color === 'bionic' || dest.virus || dest.meds > 0) return;
            if (!cardMatchesOrgan(source.virus, dest) || duplicateWildLock(dp, dest, source.virus)) return;
            out.push({
              kind: 'virusMove',
              sourcePlayer: spi,
              sourceOrgan: sourceIndex,
              player: dpi,
              organ: destIndex,
              label: sp.name + ': ' + organDisplayName(source) + ' virus -> ' + dp.name + ': ' + organDisplayName(dest),
              status: 'Move ' + cardLabel(source.virus),
              organCard: dest.card,
              virusCard: source.virus
            });
          });
        });
      }));
    } else if (card.sub === 'spin') {
      if (r.players.length > 1) {
        const i = r.players.indexOf(p), n = r.players.length;
        const left = r.players[(i - 1 + n) % n], right = r.players[(i + 1) % n];
        out.push({ kind: 'direction', direction: 'left', label: 'Left: take ' + left.name + "'s hand; your hand goes to " + right.name, status: 'Rotate all hands left' });
        out.push({ kind: 'direction', direction: 'right', label: 'Right: take ' + right.name + "'s hand; your hand goes to " + left.name, status: 'Rotate all hands right' });
      }
    } else if (['error', 'gloves', 'trick', 'second', 'freeze'].includes(card.sub)) {
      r.players.forEach((pl, pi) => { if (pl !== p && !blocked.has(pl.id) && (card.sub === 'freeze' || !isFrozen(pl)) && (card.sub !== 'trick' || !pl.trick)) out.push({ kind: 'player', player: pi, label: pl.name + (pl.freezeSkip ? ' (Frozen x' + pl.freezeSkip + ')' : '') }); });
    }
  }
  return out;
}
function targetPlayer(r, target) { return target ? r.players[target.player] : null; }
function possessive(name) { return name + (String(name || '').endsWith('s') ? "'" : "'s"); }
function organText(player, organ) { return possessive(player.name) + ' ' + organDisplayName(organ); }
function addTrick(target) { target.trick = (target.trick || 0) + 1; }
function passTrick(from, to) { if (to.trick) throw Error('That player already has Trick or Treat'); from.trick = Math.max(0, (from.trick || 0) - 1); addTrick(to); }
function applyTrick(r, target) { if (target.trick) throw Error('That player already has Trick or Treat'); addTrick(target); r.log.unshift('Trick or Treat is now on ' + target.name + '.'); }
function rotateHands(r, actor, direction, protectedIds = []) {
  if (r.players.length < 2) throw Error('Need at least 2 players');
  const i = r.players.indexOf(actor), n = r.players.length;
  const protectedSet = new Set(protectedIds || []);
  const included = r.players.map((p, pi) => ({ p, pi })).filter(x => !protectedSet.has(x.p.id));
  if (included.length < 2) {
    r.log.unshift(actor.name + ' spins hands ' + direction + ', but every other player is protected.');
    return;
  }
  const oldHands = r.players.map(p => p.hand);
  included.forEach((entry, ii) => {
    const fromEntry = direction === 'left'
      ? included[(ii - 1 + included.length) % included.length]
      : included[(ii + 1) % included.length];
    entry.p.hand = oldHands[fromEntry.pi];
  });
  const actorIndex = included.findIndex(x => x.p === actor);
  const neighbor = actorIndex >= 0
    ? (direction === 'left' ? included[(actorIndex - 1 + included.length) % included.length].p : included[(actorIndex + 1) % included.length].p)
    : (direction === 'left' ? r.players[(i - 1 + n) % n] : r.players[(i + 1) % n]);
  r.log.unshift(actor.name + ' spins hands ' + direction + ' and takes ' + neighbor.name + "'s hand.");
}
function shouldPromptHazmat(r, actor, card, target, blockedIds = []) {
  if (!target || card.sub === 'final') return false;
  const tp = targetPlayer(r, target);
  if (tp && new Set(blockedIds || []).has(tp.id)) return false;
  return !!tp && tp !== actor && !isFrozen(tp) && hasSub(tp, 'hazmat');
}
function shouldPromptGroupHazmatFirst(r, actor, card) {
  return !!(card && card.type === 'treatment' && ['gloves', 'spin'].includes(card.sub)
    && r.players.some(p => p !== actor && !isFrozen(p) && hasSub(p, 'hazmat')));
}
function finalResponderIds(r, actor, card, target, excludedIds = []) {
  if (!card || (card.type === 'treatment' && card.sub === 'final')) return [];
  const excluded = new Set(excludedIds || []);
  let candidates = [];
  if (card.type === 'treatment' && ['gloves', 'spin'].includes(card.sub)) {
    candidates = r.players.filter(p => p !== actor && !isFrozen(p));
  } else if (target) {
    const tp = targetPlayer(r, target);
    if (tp && tp !== actor && !isFrozen(tp)) candidates = [tp];
  }
  return candidates.filter(p => !excluded.has(p.id) && hasSub(p, 'final')).map(p => p.id);
}
function shouldPromptFinal(r, actor, card, target) {
  return finalResponderIds(r, actor, card, target).length > 0;
}
function startFinalPrompt(r, actor, card, target, blockedIds = []) {
  const waitingIds = finalResponderIds(r, actor, card, target);
  if (!waitingIds.length) return false;
  if (waitingIds.length === 1) {
    r.pending = { type: 'finalCard', actorId: actor.id, targetId: waitingIds[0], card, target, blockedIds };
  } else {
    r.pending = { type: 'finalGroup', actorId: actor.id, card, target, blockedIds, waitingIds };
  }
  return true;
}
function startFinalAfterHazmat(r, actor, card, target, protectedIds = []) {
  const waitingIds = finalResponderIds(r, actor, card, target, protectedIds);
  if (!waitingIds.length) return false;
  const common = { actorId: actor.id, card, target, afterHazmat: true, protectedIds };
  r.pending = waitingIds.length === 1
    ? Object.assign({ type: 'finalCard', targetId: waitingIds[0] }, common)
    : Object.assign({ type: 'finalGroup', waitingIds }, common);
  return true;
}
function continueAfterFinal(r, actor, card, target, blockedIds = []) {
  const protectedIds = (r.pending && r.pending.protectedIds) || [];
  const afterHazmat = r.pending && r.pending.afterHazmat;
  if (afterHazmat && card && card.type === 'treatment' && card.sub === 'gloves') return resolveLatexGlove(r, actor, card, protectedIds);
  if (afterHazmat && card && card.type === 'treatment' && card.sub === 'spin') return resolveSpinAround(r, actor, card, target, protectedIds);
  if (card && card.type === 'treatment' && card.sub === 'gloves') return continueLatexGlove(r, actor, card);
  if (card && card.type === 'treatment' && card.sub === 'spin') return startSpinAround(r, actor, card, target);
  if (shouldPromptHazmat(r, actor, card, target, blockedIds)) return startHazmat(r, actor, card, target, blockedIds);
  return applyCardEffect(r, actor, card, target);
}
function startHazmat(r, actor, card, target, blockedIds = []) {
  const tp = targetPlayer(r, target);
  r.pending = { type: 'hazmatCard', actorId: actor.id, targetId: tp.id, card, target, blockedIds };
}
function startLatexGlove(r, actor, card) {
  continueLatexGlove(r, actor, card);
}
function continueLatexGlove(r, actor, card) {
  const waitingIds = r.players.filter(p => p !== actor && !isFrozen(p) && hasSub(p, 'hazmat')).map(p => p.id);
  if (waitingIds.length) {
    r.pending = { type: 'glovesHazmat', actorId: actor.id, card, waitingIds, protectedIds: [] };
    return;
  }
  resolveLatexGlove(r, actor, card, []);
}
function resolveLatexGlove(r, actor, card, protectedIds) {
  const protectedSet = new Set(protectedIds || []);
  r.players.forEach(p => {
    if (p === actor || protectedSet.has(p.id) || isFrozen(p)) return;
    p.hand.forEach(y => discard(r, y));
    p.hand = [];
    p.latexSkip = true;
  });
  discard(r, card);
  actor.extraPlays = 0;
  actor.overtimeStarting = false;
  actor.secondOpinionAction = false;
  r.log.unshift(actor.name + ' plays Latex Gloves. Their turn ends.');
  return end(r);
}
function startFreeze(r, actor, card, target) {
  resolveFreeze(r, actor, card, target);
}
function resolveFreeze(r, actor, card, target) {
  const q = target && r.players[target.player];
  if (!q || q === actor) throw Error('Choose another player');
  q.freezeSkip = (q.freezeSkip || 0) + 1;
  discard(r, card);
  r.log.unshift(actor.name + ' freezes ' + q.name + '. They have ' + q.freezeSkip + ' frozen turn' + (q.freezeSkip === 1 ? '' : 's') + '.');
  return end(r);
}
function startSpinAround(r, actor, card, target) {
  const waitingIds = r.players.filter(p => p !== actor && !isFrozen(p) && hasSub(p, 'hazmat')).map(p => p.id);
  if (waitingIds.length) {
    r.pending = { type: 'spinHazmat', actorId: actor.id, card, target, waitingIds, protectedIds: [] };
    return;
  }
  resolveSpinAround(r, actor, card, target, []);
}
function resolveSpinAround(r, actor, card, target, protectedIds) {
  const frozenIds = r.players.filter(isFrozen).map(p => p.id);
  rotateHands(r, actor, target.direction, [...(protectedIds || []), ...frozenIds]);
  discard(r, card);
  actor.extraPlays = 0;
  actor.overtimeStarting = false;
  actor.secondOpinionAction = false;
  end(r);
}
function findRetarget(r, actor, card, blockedIds) {
  return targets(r, actor, card, blockedIds).find(t => canTarget(r, actor, card, t, blockedIds));
}
function findReturnVirusTarget(actor, card) {
  if (!isVirus(card)) return null;
  rebalanceWildMedicine(actor);
  const organ = actor.body.findIndex(o => o && o.meds < 2 && cardMatchesOrgan(card, o) && !duplicateWildLock(actor, o, card));
  return organ >= 0 ? { kind: 'organ', organ } : null;
}
function returnOrDiscardBlockedVirus(r, actor, card) {
  const target = findReturnVirusTarget(actor, card);
  if (target) {
    const o = actor.body[target.organ];
    if (o.meds > 0) {
      o.meds--;
      if (o.meds === 0 && o.flexibleWildMedicine) { o.flexibleWildMedicine = false; o.flexibleColors = []; o.lockedColor = null; }
      discard(r, card);
      rebalanceWildMedicine(actor);
    } else if (o.virus) {
      discard(r, o.card);
      discard(r, o.virus);
      discard(r, card);
      actor.body.splice(target.organ, 1);
    } else {
      if (card.color === 'wild' && o.card.color !== 'mutant') card.lockedColor = wildLockColor(actor, o, card);
      if (o.card.color === 'wild' && !o.lockedColor) o.lockedColor = cardColor(card);
      o.virus = card;
      o.flexibleWildMedicine = false;
      o.flexibleColors = [];
    }
    r.log.unshift('All targets blocked with Hazmat Suit. ' + cardLabel(card) + ' returns to ' + actor.name + '.');
  } else {
    discard(r, card);
    r.log.unshift('All targets blocked with Hazmat Suit. ' + cardLabel(card) + ' is discarded.');
  }
}
function applyMedicineCard(r, p, c, target) {
  const tp = r.players[target.player];
  rebalanceWildMedicine(tp);
  const t = tp.body[target.organ];
  const oldVirus = t && t.virus ? cardLabel(t.virus) : '';
  const wasMeds = t ? t.meds : 0;
  if (tp !== p && p.trick && tp.trick) throw Error('That player already has Trick or Treat');
  if (c.type === 'medicine' && t.virus && t.virus.type === 'evolvedVirus') throw Error('Only Evolved Medicine can cure an Evolved Virus');
  if (t.card.color === 'wild' && !t.lockedColor && cardColor(c) !== 'wild') {
    if (duplicateWildLock(tp, t, c)) throw Error('That player already has a ' + colorLabel(cardColor(c)) + ' organ');
    t.lockedColor = cardColor(c);
    t.lockedByMedicine = true;
    t.flexibleWildMedicine = false;
    t.flexibleColors = [];
  } else if (t.card.color === 'wild' && cardColor(c) === 'wild') {
    t.flexibleWildMedicine = true;
  }
  if (t.virus && (c.type === 'evolved' || t.virus.type !== 'evolvedVirus')) { discard(r, t.virus); t.virus = null; }
  else t.meds = Math.min(2, c.type === 'evolved' ? 2 : t.meds + 1);
  rebalanceWildMedicine(tp);
  if (tp !== p && p.trick) { passTrick(p, tp); r.log.unshift('Trick or Treat passes to ' + tp.name + '.'); }
  discard(r, c);
  const targetName = organText(tp, t);
  const result = oldVirus ? ' and cures ' + oldVirus : (t.meds >= 2 && wasMeds < 2 ? ' and makes it immune' : ' and vaccinates it');
  r.log.unshift(p.name + ' uses ' + cardLabel(c) + ' on ' + targetName + result + '.');
  return end(r);
}
function applyMixCard(r, p, c, target) {
  if (!target || !canTarget(r, p, c, target)) throw Error('Choose an affected organ');
  const mode = mixMode(c, target);
  const tp = r.players[target.player];
  const t = tp.body[target.organ];
  const targetName = organText(tp, t);
  const oldVirus = t && t.virus ? cardLabel(t.virus) : '';
  const wasMeds = t ? t.meds : 0;
  if (mode === 'medicine' && tp !== p && p.trick && tp.trick) throw Error('That player already has Trick or Treat');
  if (mode === 'virus') {
    const result = t.meds > 0 ? ' and removes one medicine' : (t.virus ? ' and destroys it' : '');
    if (t.meds > 0) {
      t.meds--;
      if (t.meds === 0 && t.flexibleWildMedicine) { t.flexibleWildMedicine = false; t.flexibleColors = []; t.lockedColor = null; }
      rebalanceWildMedicine(tp);
    } else if (t.virus) {
      discard(r, t.card);
      discard(r, t.virus);
      tp.body.splice(target.organ, 1);
    }
    discard(r, c);
    r.log.unshift(p.name + ' uses ' + cardLabel(c) + ' as a Virus on ' + targetName + result + '.');
    return end(r);
  }
  if (t.virus && t.virus.type === 'evolvedVirus') throw Error('Only Evolved Medicine can cure an Evolved Virus');
  if (t.card.color === 'wild' && cardColor({ type: 'medicine', color: 'wild' }) === 'wild') t.flexibleWildMedicine = true;
  if (t.virus) { discard(r, t.virus); t.virus = null; }
  else t.meds = Math.min(2, t.meds + 1);
  rebalanceWildMedicine(tp);
  if (tp !== p && p.trick) { passTrick(p, tp); r.log.unshift('Trick or Treat passes to ' + tp.name + '.'); }
  discard(r, c);
  const medicineTarget = organText(tp, t);
  const result = oldVirus ? ' and cures ' + oldVirus : (t.meds >= 2 && wasMeds < 2 ? ' and makes it immune' : ' and vaccinates it');
  r.log.unshift(p.name + ' uses ' + cardLabel(c) + ' as a Medicine on ' + medicineTarget + result + '.');
  return end(r);
}
function applyCardEffect(r, p, c, target) {
  if (c.type === 'organ') {
    if (c.color === 'mutant') {
      if (!target || !canTarget(r, p, c, target)) throw Error('Choose one of your organs to replace');
      if (ownsOrganColor(p, 'mutant')) throw Error('You already have a Mutant organ');
      const old = p.body[target.organ];
      if (!old) throw Error('Choose one of your organs to replace');
      const oldName = organDisplayName(old);
      discard(r, old.card);
      if (old.virus) discard(r, old.virus);
      p.body[target.organ] = { card: c, virus: null, meds: 0, lockedColor: null, lockedByMedicine: false, flexibleWildMedicine: false };
      rebalanceWildMedicine(p);
      r.log.unshift(p.name + ' replaces ' + oldName + ' with Mutant Organ.');
      return end(r);
    }
    if (c.color === 'wild' && missingOrganColors(p).length === 0) throw Error('Wild Organ cannot copy a color you already own');
    if (colors.includes(c.color) && ownsOrganColor(p, c.color)) throw Error('You already have a ' + colorLabel(c.color) + ' organ');
    p.body.push({ card: c, virus: null, meds: 0, lockedColor: null, lockedByMedicine: false, flexibleWildMedicine: false });
    rebalanceWildMedicine(p);
    r.log.unshift(p.name + ' adds ' + organDisplayName({ card: c }) + '.');
    return end(r);
  }
  if (['virus', 'evolvedVirus', 'medicine', 'evolved'].includes(c.type)) {
    if (!target) throw Error('Choose target');
    if (isVirus(c) && r.players[target.player] === p) throw Error('You cannot use a virus on your own organ');
    if (isMedicine(c) && r.players[target.player] !== p && !p.trick) throw Error('You need Trick or Treat to give medicine to another player');
    const t = r.players[target.player].body[target.organ];
    const tp = r.players[target.player];
    if (!t) throw Error('Choose target');
    if (isVirus(c)) {
      const targetName = organText(tp, t);
      const result = t.meds > 0 ? ' and removes one medicine' : (t.virus ? ' and destroys it' : '');
      if (duplicateWildLock(tp, t, c)) throw Error('That player already has a ' + colorLabel(cardColor(c)) + ' organ');
      if (t.meds > 0) {
        t.meds--;
        if (t.meds === 0 && t.flexibleWildMedicine) { t.flexibleWildMedicine = false; t.flexibleColors = []; t.lockedColor = null; }
        discard(r, c);
        rebalanceWildMedicine(tp);
      }
      else if (t.virus) { discard(r, t.card); discard(r, t.virus); discard(r, c); tp.body.splice(target.organ, 1); }
      else { if (c.color === 'wild' && t.card.color !== 'mutant') c.lockedColor = wildLockColor(tp, t, c); if (t.card.color === 'wild' && !t.lockedColor) t.lockedColor = cardColor(c); t.virus = c; t.flexibleWildMedicine = false; t.flexibleColors = []; }
      r.log.unshift(p.name + ' uses ' + cardLabel(c) + ' on ' + targetName + result + '.');
      return end(r);
    }
    return applyMedicineCard(r, p, c, target);
  }
  if (c.type !== 'treatment') return end(r);
  if (isMix(c)) return applyMixCard(r, p, c, target);
  let detailLog = null;
  if (c.sub === 'overtime') { p.extraPlays = 2; p.overtimeStarting = true; r.log.unshift(p.name + ' may take 2 Overtime actions: play or discard each action. Cards refill after the turn ends.'); }
  else if (c.sub === 'hazmat') throw Error('Hazmat Suit can only be used as a reaction when another player targets you');
  else if (c.sub === 'gloves') return startLatexGlove(r, p, c);
  else if (c.sub === 'phantom') {
    if (!r.discard.length) throw Error('Discard pile is empty');
    const top = r.discard.pop();
    discard(r, c);
    p.hand.push(top);
    resetTimer(r);
    r.log.unshift(p.name + ' plays Phantom and takes the top discard card. They may play, keep, or discard it.');
    return;
  }
  else if (c.sub === 'spin') {
    if (!target || !canTarget(r, p, c, target)) throw Error('Choose left or right');
    return startSpinAround(r, p, c, target);
  }
  else if (c.sub === 'freeze') {
    const q = r.players[target.player];
    if (!q || q === p) throw Error('Choose another player');
    return startFreeze(r, p, c, target);
  }
  else if (c.sub === 'trick') { if (!target) throw Error('Choose target'); applyTrick(r, r.players[target.player]); }
  else if (c.sub === 'second') {
    const q = r.players[target.player];
    if (!q || q === p) throw Error('Choose another player');
    [p.hand, q.hand] = [q.hand, p.hand];
    if (!q.hand.length) {
      q.latexSkip = true;
      q.extraPlays = 0;
      q.overtimeStarting = false;
      q.secondOpinionAction = false;
    }
    p.secondOpinionAction = true;
    discard(r, c);
    resetTimer(r);
    r.log.unshift(p.name + ' swaps hands with ' + q.name + ' and may play 1 card or skip. Discard is locked until their next turn.' + (!q.hand.length ? ' ' + q.name + ' received no cards and will draw a new hand then skip their next turn.' : ''));
    return;
  }
  else if (c.sub === 'error') {
    const q = r.players[target.player];
    if (!q || q === p) throw Error('Choose another player');
    const pTrick = p.trick || 0;
    const qTrick = q.trick || 0;
    detailLog = p.name + ' swaps all organs with ' + q.name + ' using Medical Error.' + (pTrick || qTrick ? ' Trick or Treat moves with the swapped body.' : '');
    [p.body, q.body] = [q.body, p.body];
    p.trick = qTrick;
    q.trick = pTrick;
    rebalanceWildMedicine(p);
    rebalanceWildMedicine(q);
  }
  else if (c.sub === 'mistake') {
    const q = r.players[target.player], own = p.body[target.ownOrgan], other = q && q.body[target.organ];
    if (!q || q === p || !own || !other) throw Error('Choose two organs to swap');
    if (swapWouldDuplicate(p, q, own, other)) throw Error('A player cannot end up with duplicate organ colors');
    detailLog = p.name + ' swaps ' + organText(p, own) + ' with ' + organText(q, other) + ' using Alien Transplant.';
    [p.body[target.ownOrgan], q.body[target.organ]] = [q.body[target.organ], p.body[target.ownOrgan]];
    rebalanceWildMedicine(p);
    rebalanceWildMedicine(q);
  }
  else if (c.sub === 'swap') {
    const q = r.players[target.player], own = p.body[target.ownOrgan], other = q && q.body[target.organ];
    if (!q || q === p || !own || !other) throw Error('Choose two organs to swap');
    if ((own.meds >= 2 && own.card.color !== 'mutant') || (other.meds >= 2 && other.card.color !== 'mutant')) throw Error('Immune organs cannot be swapped');
    if (swapWouldDuplicate(p, q, own, other)) throw Error('A player cannot end up with duplicate organ colors');
    detailLog = p.name + ' swaps ' + organText(p, own) + ' with ' + organText(q, other) + ' using Transplant.';
    [p.body[target.ownOrgan], q.body[target.organ]] = [q.body[target.organ], p.body[target.ownOrgan]];
    rebalanceWildMedicine(p);
    rebalanceWildMedicine(q);
  }
  else if (c.sub === 'steal' || stealerColor(c)) {
    const q = r.players[target.player], o = q && q.body[target.organ], sc = stealerColor(c);
    if (!q || q === p || !o) throw Error('Choose target');
    if (c.sub === 'steal' && o.meds >= 2) throw Error('Immune organs cannot be stolen');
    if (sc && orgColor(o) !== sc) throw Error('That Stealer can only steal ' + colorLabel(sc) + ' organs');
    if (ownsOrganColor(p, orgColor(o))) throw Error('You already have a ' + colorLabel(orgColor(o)) + ' organ');
    detailLog = p.name + ' steals ' + organText(q, o) + ' using ' + cardLabel(c) + '.';
    p.body.push(q.body.splice(target.organ, 1)[0]);
    if (p.skin === 'skin-organ-thief' && c.sub === 'steal') r.skinEffect = { type: 'organ-thief', targetId: q.id, actorName: p.name, image: 'images/organ-thief-body-popup.png', expires: Date.now() + 4000 };
    rebalanceWildMedicine(p);
    rebalanceWildMedicine(q);
  }
  else if (c.sub === 'spread') {
    if (!canTarget(r, p, c, target)) throw Error('Choose a valid Contagion move');
    const sp = r.players[target.sourcePlayer], dp = r.players[target.player];
    const source = sp.body[target.sourceOrgan], dest = dp.body[target.organ];
    const virus = source.virus;
    detailLog = p.name + ' moves ' + cardLabel(virus) + ' from ' + organText(sp, source) + ' to ' + organText(dp, dest) + ' using Contagion.';
    source.virus = null;
    if (virus.color === 'wild' && dest.card.color !== 'mutant') virus.lockedColor = wildLockColor(dp, dest, virus);
    if (dest.card.color === 'wild' && !dest.lockedColor) dest.lockedColor = cardColor(virus);
    dest.virus = virus;
    dest.flexibleWildMedicine = false;
    dest.flexibleColors = [];
    rebalanceWildMedicine(sp);
    rebalanceWildMedicine(dp);
  }
  else if (c.sub === 'quarantine') {
    const tp = r.players[target.player];
    if (tp !== p && !p.trick) throw Error('You need Trick or Treat to use Quarantine on another player');
    if (tp !== p && p.trick && tp.trick) throw Error('That player already has Trick or Treat');
    const o = tp.body[target.organ];
    if (o && o.virus) { detailLog = p.name + ' quarantines ' + cardLabel(o.virus) + ' from ' + organText(tp, o) + '.'; r.quarantine.push(o.virus); o.virus = null; }
    if (tp !== p && p.trick) { passTrick(p, tp); r.log.unshift('Trick or Treat passes to ' + tp.name + '.'); }
  }
  else if (c.sub === 'nomedic') {
    const tp = r.players[target.player];
    const o = tp && tp.body[target.organ];
    if (!o || o.meds <= 0) throw Error('Choose a vaccinated or immune organ');
    const removed = o.meds;
    for (let i = 0; i < removed; i++) discard(r, { id: Date.now() + i, type: 'medicine', color: 'wild' });
    o.meds = 0;
    o.lockedByMedicine = false;
    o.flexibleWildMedicine = false;
    o.flexibleColors = [];
    if (o.card.color === 'wild' && !o.virus) o.lockedColor = null;
    detailLog = p.name + ' uses No Medic on ' + organText(tp, o) + ' and removes ' + removed + ' medicine' + (removed === 1 ? '' : 's') + '.';
    rebalanceWildMedicine(tp);
  }

  discard(r, c);
  r.log.unshift(detailLog || (p.name + ' plays ' + cardLabel(c) + '.'));
  return end(r);
}
function useFinalDecision(r, p, cardId) {
  if (isFrozen(p)) throw Error('You are frozen and cannot play cards');
  if (!r.lastAction) throw Error('No recent card to cancel');
  if (r.lastAction.actorId === p.id) throw Error('Final Decision can only cancel another player');
  const finalCard = cardId ? p.hand.find(c => c.id === cardId) : p.hand.find(c => c.type === 'treatment' && c.sub === 'final');
  if (!finalCard || finalCard.type !== 'treatment' || finalCard.sub !== 'final') throw Error('Final Decision card not found');
  const last = r.lastAction;
  restoreSnapshot(r, last.before);
  const restoredPlayer = r.players.find(x => x.id === p.id);
  if (!restoredPlayer) throw Error('Player not found');
  const usedFinal = removeHand(restoredPlayer, finalCard.id) || removeSub(restoredPlayer, 'final') || finalCard;
  discard(r, last.card);
  discard(r, usedFinal);
  restoredPlayer.hazmatPenalty = true;
  r.lastAction = null;
  r.log.unshift(restoredPlayer.name + ' cancels ' + cardLabel(last.card) + ' with Final Decision. Both cards are discarded, and they refill after their next turn action.');
  if (r.players[r.turn] && r.players[r.turn].id === restoredPlayer.id) {
    resetTimer(r);
    return;
  }
  return end(r);
}
function end(r) {
  if (r.winner) return;
  const p = r.players[r.turn];
  checkWin(r);
  if (r.pending && r.pending.type === 'victory') return;
  if (p.overtimeStarting) {
    p.overtimeStarting = false;
    p.secondOpinionAction = false;
    resetTimer(r);
    r.log.unshift(p.name + ' has 2 Overtime actions: play or discard each action.');
    return;
  }
  if (p.extraPlays > 0) { p.extraPlays--; if (p.extraPlays > 0) { resetTimer(r); r.log.unshift(p.name + ' has ' + p.extraPlays + ' Overtime action left.'); return; } }
  if (p.secondOpinionAction) {
    p.secondOpinionAction = false;
    drawTo(r, p, 3);
    p.hazmatPenalty = false;
    advanceTurn(r);
    checkWin(r);
    return;
  }
  drawTo(r, p, 3);
  p.hazmatPenalty = false;
  advanceTurn(r);
  checkWin(r);
}
function advanceTurn(r) {
  if (!r.players.length) return;
  for (let i = 0; i < r.players.length; i++) {
    r.turn = (r.turn + 1) % r.players.length;
    const next = r.players[r.turn];
    if (next.latexSkip) {
      next.latexSkip = false;
      next.extraPlays = 0;
      next.overtimeStarting = false;
      drawTo(r, next, 3);
      r.log.unshift(next.name + ' draws a new hand and skips their turn.');
      continue;
    }
    if (next.freezeSkip) {
      next.freezeSkip = Math.max(0, (next.freezeSkip || 0) - 1);
      next.extraPlays = 0;
      next.overtimeStarting = false;
      next.secondOpinionAction = false;
      drawForTurnStart(r, next);
      r.log.unshift(next.name + ' is frozen and skips their turn' + (next.freezeSkip ? ' (' + next.freezeSkip + ' frozen turn' + (next.freezeSkip === 1 ? '' : 's') + ' left).' : '.'));
      continue;
    }
    drawForTurnStart(r, next);
    resetTimer(r);
    return;
  }
  drawForTurnStart(r, r.players[r.turn]);
  resetTimer(r);
}
function checkWin(r) {
  if (r.winner || (r.pending && r.pending.type === 'victory')) return;
  for (const p of r.players) {
    const set = new Set(p.body.filter(o => !o.virus).map(orgColor).filter(Boolean));
    const wild = p.body.filter(o => !o.virus && !orgColor(o)).length;
    if (!p.trick && set.size + Math.min(wild, 4 - set.size) >= 4) {
      r.pending = { type: 'victory', winnerId: p.id, winnerName: p.name, deadline: Date.now() + VICTORY_MS };
      r.log.unshift(p.name + ' is about to win! Final Decision can still cancel the latest card.');
      return;
    }
  }
}
function startRematchWindow(r) {
  r.rematch = { deadline: Date.now() + REMATCH_MS, votes: [] };
  r.log.unshift('Rematch voting started. Players have 30 seconds to join the next round.');
}
function rematchVote(r, p) {
  if (!r.winner || !r.rematch) throw Error('Rematch is not open yet');
  if (Date.now() >= r.rematch.deadline) throw Error('Rematch voting ended');
  if (!r.rematch.votes.includes(p.id)) r.rematch.votes.push(p.id);
  r.log.unshift(p.name + ' clicked Rematch. (' + r.rematch.votes.length + '/' + r.players.length + ')');
}
function finishRematch(r) {
  if (!r.rematch) return;
  const votes = new Set(r.rematch.votes || []);
  const keep = r.players.filter(p => votes.has(p.id));
  if (keep.length < 2) {
    r.log.unshift('Rematch cancelled. At least 2 players must click Rematch.');
    r.rematch = null;
    return;
  }
  r.players = keep;
  r.host = keep[0].id;
  r.deck = makeDeck();
  r.discard = [];
  r.quarantine = [];
  r.emote = null;
  r.skinEffect = null;
  r.turn = 0;
  r.turnDeadline = null;
  r.started = true;
  r.winner = null;
  r.pending = null;
  r.lastAction = null;
  r.rematch = null;
  r.players.forEach(p => {
    resetPlayerForRound(p);
    drawTo(r, p, 3);
  });
  resetTimer(r);
  r.log.unshift('Rematch started with ' + keep.length + ' players.');
}
function skipExpired(r) {
  if (r.winner && r.rematch && Date.now() >= r.rematch.deadline) {
    finishRematch(r);
    return;
  }
  if (r.pending && r.pending.type === 'victory') {
    if (Date.now() >= r.pending.deadline) {
      const winner = r.players.find(p => p.id === r.pending.winnerId);
      if (winner) {
        winner.coins = (winner.coins || 0) + 100;
        savePlayerCoins(winner.id, winner.coins);
      }
      r.winner = r.pending.winnerName;
      r.pending = null;
      r.log.unshift(r.winner + ' wins and earns 100 coins!');
      startRematchWindow(r);
    }
    return;
  }
  if (r.pending && r.pending.type === 'latexFinal') {
    if (Date.now() < r.pending.deadline) return;
    const actor = r.players.find(p => p.id === r.pending.actorId);
    const card = r.pending.card;
    r.pending = null;
    if (actor && card) continueLatexGlove(r, actor, card);
    return;
  }
  if (r.pending && r.pending.type === 'freezeFinal') {
    if (Date.now() < r.pending.deadline) return;
    const actor = r.players.find(p => p.id === r.pending.actorId);
    const card = r.pending.card;
    const target = r.pending.target;
    r.pending = null;
    if (actor && card) resolveFreeze(r, actor, card, target);
    return;
  }
  if (!r.started || r.winner || r.pending || !r.turnDeadline || Date.now() < r.turnDeadline) return;
  const p = r.players[r.turn];
  p.extraPlays = 0;
  p.overtimeStarting = false;
  p.secondOpinionAction = false;
  drawTo(r, p, 3);
  p.hazmatPenalty = false;
  r.log.unshift(p.name + ' ran out of time and their turn was skipped.');
  advanceTurn(r);
  checkWin(r);
}
function publicPending(r, pid) {
  if (!r.pending) return null;
  const actor = r.players.find(p => p.id === r.pending.actorId);
  const target = r.players.find(p => p.id === r.pending.targetId);
  if (r.pending.type === 'victory') return { type: 'victory', message: r.pending.winnerName + ' is about to win! Final Decision can still cancel the latest card.', deadline: r.pending.deadline };
  if (r.pending.type === 'finalCard' && r.pending.targetId === pid) return { type: 'final', message: (actor ? actor.name : 'A player') + ' is playing ' + cardLabel(r.pending.card) + ' on you. Use Final Decision?' };
  if (r.pending.type === 'finalGroup' && (r.pending.waitingIds || []).includes(pid)) return { type: 'final', message: (actor ? actor.name : 'A player') + ' is playing ' + cardLabel(r.pending.card) + '. Use Final Decision?' };
  if (r.pending.type === 'latexFinal') return { type: 'waiting', message: (actor ? actor.name : 'A player') + ' played Latex Gloves. Final Decision can still cancel it.', deadline: r.pending.deadline };
  if (r.pending.type === 'freezeFinal') return { type: 'waiting', message: (actor ? actor.name : 'A player') + ' played Freeze. Final Decision can still cancel it.', deadline: r.pending.deadline };
  if (r.pending.type === 'hazmatCard' && r.pending.targetId === pid) return { type: 'hazmat', message: (actor ? actor.name : 'A player') + ' is targeting you with ' + cardLabel(r.pending.card) + '. Use Hazmat Suit?' };
  if (r.pending.type === 'glovesHazmat' && (r.pending.waitingIds || []).includes(pid)) return { type: 'hazmat', message: (actor ? actor.name : 'A player') + ' played Latex Gloves. Use Hazmat Suit to keep your hand?' };
  if (r.pending.type === 'spinHazmat' && (r.pending.waitingIds || []).includes(pid)) return { type: 'hazmat', message: (actor ? actor.name : 'A player') + ' played Spin Around. Use Hazmat Suit to keep your hand out of the spin?' };
  if (r.pending.type === 'retarget' && r.pending.actorId === pid) return { type: 'retarget', message: 'Choose another target for ' + cardLabel(r.pending.card) + '.', targets: targets(r, actor, r.pending.card, r.pending.blockedIds || []) };
  return { type: 'waiting', message: r.pending.type === 'hazmatCard' ? 'Waiting for ' + (target ? target.name : 'target') + ' to choose Hazmat.' : r.pending.type === 'glovesHazmat' ? 'Waiting for Hazmat choices.' : (r.pending.type === 'latexFinal' || r.pending.type === 'freezeFinal' || r.pending.type === 'finalCard' || r.pending.type === 'finalGroup') ? 'Waiting for Final Decision.' : 'Waiting for ' + (actor ? actor.name : 'player') + ' to choose another target.' };
}
function roomPublic(r, pid) {
  skipExpired(r);
  const me = r.players.find(p => p.id === pid) || r.players[0];
  return {
    started: r.started,
    winner: r.winner,
    serverTime: Date.now(),
    turnDeadline: r.turnDeadline,
    currentPlayerId: r.players[r.turn] && r.players[r.turn].id,
    deckCount: r.deck.length,
    discardCount: r.discard.length,
    quarantineCount: r.quarantine.length,
    emote: r.emote && r.emote.expires > Date.now() ? r.emote : null,
    skinEffect: r.skinEffect && r.skinEffect.expires > Date.now() ? r.skinEffect : null,
    currentPlayerName: (r.players[r.turn] ? r.players[r.turn].name : '') + (((r.players[r.turn] && r.players[r.turn].extraPlays) || (r.players[r.turn] && r.players[r.turn].overtimeStarting)) ? ' - Overtime' : ((r.players[r.turn] && r.players[r.turn].secondOpinionAction) ? ' - Second Opinion' : '')),
    isHost: r.host === pid,
    canAct: r.started && !r.winner && !r.pending && !isFrozen(me) && r.players[r.turn] && r.players[r.turn].id === pid,
    canFinal: r.started && !r.winner && !isFrozen(me) && !!r.lastAction && r.lastAction.actorId !== pid && me.hand.some(c => c.type === 'treatment' && c.sub === 'final'),
    lastActionText: r.lastAction ? r.lastAction.text : '',
    pending: publicPending(r, pid),
    rematch: r.rematch ? { active: !!r.winner, deadline: r.rematch.deadline, count: (r.rematch.votes || []).length, total: r.players.length, joined: (r.rematch.votes || []).includes(pid) } : null,
    players: r.players.map((p, i) => ({ id: p.id, name: p.name, nameplate: p.nameplate || '', cosmetic: p.cosmetic || '', perk: p.perk || '', skin: p.skin || '', coins: p.coins || 0, handCount: p.hand.length, body: p.body, isTurn: i === r.turn, trick: p.trick || 0, freezeSkip: p.freezeSkip || 0 })),
    me: { id: me.id, name: me.name, nameplate: me.nameplate || '', cosmetic: me.cosmetic || '', perk: me.perk || '', skin: me.skin || '', coins: me.coins || 0, hand: me.hand, body: me.body, extraPlays: me.extraPlays || 0, overtimeStarting: !!me.overtimeStarting, secondOpinionAction: !!me.secondOpinionAction, freezeSkip: me.freezeSkip || 0 },
    log: r.log.slice(0, 25)
  };
}
function play(r, p, cardId, target) {
  if (isFrozen(p)) throw Error('You are frozen and cannot play cards');
  if (r.players[r.turn] !== p) throw Error('Not your turn');
  const preview = p.hand.find(c => c.id === cardId);
  if (!preview) throw Error('Card not found');
  if (preview.type === 'treatment' && preview.sub === 'final') throw Error('Final Decision can only be used as a reaction to another player');
  if (preview.type === 'treatment' && preview.sub === 'hazmat') throw Error('Hazmat Suit can only be used as a reaction when another player targets you');
  if (preview.type === 'treatment' && preview.sub === 'phantom' && !r.discard.length) throw Error('Discard pile is empty');
  if (isVirus(preview) && target && r.players[target.player] === p) throw Error('You cannot use a virus on your own organ');
  if (isMedicine(preview) && target && r.players[target.player] !== p && !p.trick) throw Error('You need Trick or Treat to give medicine to another player');
  if (isMix(preview) && !mixMode(preview, target)) throw Error('Choose Virus or Medicine');
  if (target && !canTarget(r, p, preview, target)) throw Error('Choose another valid target');
  const c = removeHand(p, cardId);
  if (!c) throw Error('Card not found');
  if (isMix(c)) c.mixMode = mixMode(preview, target);
  r.lastAction = { actorId: p.id, card: clone(c), before: snapshot(r), text: p.name + ' played ' + cardLabel(c) + (isMix(c) ? ' as ' + (c.mixMode === 'virus' ? 'Virus' : 'Medicine') : '') };
  if (shouldPromptHazmat(r, p, c, target, [])) return startHazmat(r, p, c, target, []);
  if (shouldPromptGroupHazmatFirst(r, p, c)) return applyCardEffect(r, p, c, target);
  if (shouldPromptFinal(r, p, c, target)) return startFinalPrompt(r, p, c, target, []);
  return applyCardEffect(r, p, c, target);
}
function playerId(id) {
  return (typeof id === 'string' && /^[a-z0-9_-]{6,64}$/i.test(id)) ? id : Math.random().toString(36).slice(2);
}
function makePlayer(name, id) {
  const savedId = playerId(id);
  const account = accountDb.accounts[savedId];
  return { id: savedId, name, nameplate: (account && account.equippedNameplate) || '', cosmetic: (account && account.equippedCosmetic) || '', perk: (account && account.equippedPerk) || '', skin: (account && account.equippedSkin) || '', coins: (account && account.coins) || coinBank.get(savedId) || 0, hand: [], body: [] };
}
function create(name, id) {
  const room = codeRoom(), p = makePlayer(name, id);
  const r = { room, host: p.id, players: [p], deck: makeDeck(), discard: [], quarantine: [], emote: null, skinEffect: null, turn: 0, turnDeadline: null, started: false, winner: null, pending: null, rematch: null, lastAction: null, log: ['Room created.'] };
  rooms.set(room, r);
  return { room, playerId: p.id };
}
function join(room, name, id) {
  const r = rooms.get(room);
  if (!r) throw Error('Room not found');
  if (r.started) throw Error('Game already started');
  const savedId = playerId(id);
  const existing = r.players.find(p => p.id === savedId);
  if (existing) {
    existing.name = name;
    existing.nameplate = (accountDb.accounts[savedId] && accountDb.accounts[savedId].equippedNameplate) || existing.nameplate || '';
    existing.cosmetic = (accountDb.accounts[savedId] && accountDb.accounts[savedId].equippedCosmetic) || existing.cosmetic || '';
    existing.perk = (accountDb.accounts[savedId] && accountDb.accounts[savedId].equippedPerk) || existing.perk || '';
    existing.skin = (accountDb.accounts[savedId] && accountDb.accounts[savedId].equippedSkin) || existing.skin || '';
    existing.coins = coinBank.get(savedId) || existing.coins || 0;
    return { playerId: existing.id };
  }
  if (r.players.length >= 6) throw Error('Room full');
  const p = makePlayer(name, savedId);
  r.players.push(p);
  r.log.unshift(name + ' joined.');
  return { playerId: p.id };
}
function start(r, pid) {
  if (r.host !== pid) throw Error('Only host can start');
  r.started = true;
  r.players.forEach(p => drawTo(r, p, 3));
  resetTimer(r);
  r.log.unshift('Game started.');
}
function json(res, code, obj) { res.writeHead(code, { 'content-type': 'application/json' }); res.end(JSON.stringify(obj)); }
function body(req) { return new Promise(resolve => { let b = ''; req.on('data', d => b += d); req.on('end', () => resolve(b ? JSON.parse(b) : {})); }); }


setInterval(() => rooms.forEach(skipExpired), 1000);

const server = http.createServer(async (req, res) => {
  try {
    if (req.url.startsWith('/api/')) {
      const b = await body(req);
      if (req.url === '/api/account') return json(res, 200, signInAccount(b.email, b.pin, b.name, b.backup));
      if (req.url === '/api/shop') return json(res, 200, shopState(requireAccount(b.accountToken)));
      if (req.url === '/api/redeem') return json(res, 200, redeemCode(b.accountToken, b.code));
      if (req.url === '/api/buy') return json(res, 200, buyShopItem(b.accountToken, b.itemId));
      if (req.url === '/api/equip-emote') return json(res, 200, equipEmote(b.accountToken, b.itemId));
      if (req.url === '/api/unequip-emote') return json(res, 200, unequipEmote(b.accountToken, b.itemId));
      if (req.url === '/api/equip-nameplate') return json(res, 200, equipNameplate(b.accountToken, b.itemId));
      if (req.url === '/api/unequip-nameplate') return json(res, 200, unequipNameplate(b.accountToken));
      if (req.url === '/api/equip-cosmetic') return json(res, 200, equipCosmetic(b.accountToken, b.itemId));
      if (req.url === '/api/unequip-cosmetic') return json(res, 200, unequipCosmetic(b.accountToken));
      if (req.url === '/api/equip-perk') return json(res, 200, equipPerk(b.accountToken, b.itemId));
      if (req.url === '/api/unequip-perk') return json(res, 200, unequipPerk(b.accountToken));
      if (req.url === '/api/equip-skin') return json(res, 200, equipSkin(b.accountToken, b.itemId));
      if (req.url === '/api/unequip-skin') return json(res, 200, unequipSkin(b.accountToken));
      if (req.url === '/api/create') { const a = requireAccount(b.accountToken); return json(res, 200, create(a.name, a.id)); }
      if (req.url === '/api/join') { const a = requireAccount(b.accountToken); return json(res, 200, join((b.room || '').toUpperCase(), a.name, a.id)); }
      const r = rooms.get((b.room || '').toUpperCase());
      if (!r) throw Error('Room not found');
      skipExpired(r);
      const p = r.players.find(x => x.id === b.playerId);
      if (!p) throw Error('Player not found');
      if (req.url === '/api/start') { start(r, b.playerId); return json(res, 200, { ok: true }); }
      if (req.url === '/api/state') return json(res, 200, roomPublic(r, b.playerId));
      if (req.url === '/api/rematch') { rematchVote(r, p); return json(res, 200, { ok: true }); }
      if (req.url === '/api/emote') { useEmote(r, p, b.accountToken, b.itemId); return json(res, 200, { ok: true }); }
      if (req.url === '/api/targets') {
        const c = p.hand.find(x => x.id === b.cardId);
        const targetCard = c && isMix(c) ? Object.assign({}, c, { mixMode: b.mode }) : c;
        return json(res, 200, { targets: targetCard ? targets(r, p, targetCard) : [] });
      }
      if (req.url === '/api/action') {
        if (b.kind === 'finalDecision') { useFinalDecision(r, p, b.cardId); }
        else if (r.pending) {
          if (b.kind === 'finalResponse') {
            if (isFrozen(p)) throw Error('You are frozen and cannot play Final Decision');
            if (r.pending.type === 'finalGroup') {
              if (!(r.pending.waitingIds || []).includes(p.id)) throw Error('No Final Decision response waiting for you');
              if (b.use) {
                useFinalDecision(r, p, b.cardId);
              } else {
                r.pending.waitingIds = (r.pending.waitingIds || []).filter(id => id !== p.id);
                if (!r.pending.waitingIds.length) {
                  const actor = r.players.find(x => x.id === r.pending.actorId);
                  const card = r.pending.card;
                  const target = r.pending.target;
                  const blocked = r.pending.blockedIds || [];
                  const afterHazmat = r.pending.afterHazmat;
                  const protectedIds = r.pending.protectedIds || [];
                  r.pending = null;
                  if (afterHazmat && card && card.type === 'treatment' && card.sub === 'spin') resolveSpinAround(r, actor, card, target, protectedIds);
                  else if (afterHazmat && card && card.type === 'treatment' && card.sub === 'gloves') resolveLatexGlove(r, actor, card, protectedIds);
                  else continueAfterFinal(r, actor, card, target, blocked);
                }
              }
            } else {
              if (r.pending.type !== 'finalCard' || r.pending.targetId !== p.id) throw Error('No Final Decision response waiting for you');
              if (b.use) {
                useFinalDecision(r, p, b.cardId);
              } else {
                const actor = r.players.find(x => x.id === r.pending.actorId);
                const card = r.pending.card, target = r.pending.target, blocked = r.pending.blockedIds || [];
                const afterHazmat = r.pending.afterHazmat;
                const protectedIds = r.pending.protectedIds || [];
                r.pending = null;
                if (afterHazmat && card && card.type === 'treatment' && card.sub === 'spin') resolveSpinAround(r, actor, card, target, protectedIds);
                else if (afterHazmat && card && card.type === 'treatment' && card.sub === 'gloves') resolveLatexGlove(r, actor, card, protectedIds);
                else continueAfterFinal(r, actor, card, target, blocked);
              }
            }
          } else if (b.kind === 'hazmatResponse') {
            if (isFrozen(p)) throw Error('You are frozen and cannot play Hazmat Suit');
            if (r.pending.type === 'glovesHazmat' || r.pending.type === 'spinHazmat') {
              if (!(r.pending.waitingIds || []).includes(p.id)) throw Error('No Hazmat response waiting for you');
              if (b.use) {
                discard(r, removeSub(p, 'hazmat'));
                p.hazmatPenalty = true;
                r.pending.protectedIds = [...(r.pending.protectedIds || []), p.id];
                r.log.unshift(p.name + ' blocks ' + cardLabel(r.pending.card) + ' with Hazmat Suit.');
              }
              r.pending.waitingIds = (r.pending.waitingIds || []).filter(id => id !== p.id);
              if (!r.pending.waitingIds.length) {
                const actor = r.players.find(x => x.id === r.pending.actorId);
                const card = r.pending.card;
                const target = r.pending.target;
                const protectedIds = r.pending.protectedIds || [];
                const type = r.pending.type;
                r.pending = null;
                if (startFinalAfterHazmat(r, actor, card, target, protectedIds)) return;
                if (type === 'spinHazmat') resolveSpinAround(r, actor, card, target, protectedIds);
                else resolveLatexGlove(r, actor, card, protectedIds);
              }
            } else {
            if (r.pending.type !== 'hazmatCard' || r.pending.targetId !== p.id) throw Error('No Hazmat response waiting for you');
            const actor = r.players.find(x => x.id === r.pending.actorId);
            const blocked = [...(r.pending.blockedIds || []), p.id];
            if (b.use) {
              discard(r, removeSub(p, 'hazmat'));
              p.hazmatPenalty = true;
              r.log.unshift(p.name + ' blocks ' + cardLabel(r.pending.card) + ' with Hazmat Suit. They refill after their next turn action.');
              const next = findRetarget(r, actor, r.pending.card, blocked);
              if (next) r.pending = { type: 'retarget', actorId: actor.id, card: r.pending.card, blockedIds: blocked };
              else {
                const blockedCard = r.pending.card;
                r.pending = null;
                if (isVirus(blockedCard)) returnOrDiscardBlockedVirus(r, actor, blockedCard);
                else { discard(r, blockedCard); r.log.unshift('No other valid target. ' + cardLabel(blockedCard) + ' is discarded.'); }
                end(r);
              }
            } else {
              const card = r.pending.card, target = r.pending.target;
              r.pending = null;
              if (shouldPromptFinal(r, actor, card, target)) startFinalPrompt(r, actor, card, target, blocked);
              else applyCardEffect(r, actor, card, target);
            }
            }
          } else if (b.kind === 'retargetCard') {
            if (isFrozen(p)) throw Error('You are frozen and cannot play cards');
            if (r.pending.type !== 'retarget' || r.pending.actorId !== p.id) throw Error('No retarget waiting for you');
            const card = r.pending.card, blocked = r.pending.blockedIds || [], target = b.target;
            if (!canTarget(r, p, card, target, blocked)) throw Error('Choose another valid target');
            if (shouldPromptHazmat(r, p, card, target, blocked)) startHazmat(r, p, card, target, blocked);
            else if (shouldPromptFinal(r, p, card, target)) startFinalPrompt(r, p, card, target, blocked);
            else { r.pending = null; applyCardEffect(r, p, card, target); }
          } else throw Error('A reaction is waiting');
        } else if (b.kind === 'skipSecond') {
          if (isFrozen(p)) throw Error('You are frozen and cannot play cards');
          if (r.players[r.turn] !== p || !p.secondOpinionAction) throw Error('You cannot skip now');
          r.log.unshift(p.name + ' skips their Second Opinion action.');
          end(r);
        } else if (b.kind === 'discard') {
          if (isFrozen(p)) throw Error('You are frozen and cannot discard cards');
          if (p.secondOpinionAction) throw Error('You cannot discard after Second Opinion until your next turn');
          const ids = Array.isArray(b.cardIds) ? b.cardIds : [b.cardId];
          const overtime = !!(p.extraPlays > 0 || p.overtimeStarting);
          if (overtime) { if (ids.length !== 1) throw Error('During Overtime choose only 1 card to discard for this action'); }
          else if (ids.length < 1 || ids.length > 3) throw Error('Discard 1 to 3 cards');
          const discarded = ids.slice(0, overtime ? 1 : 3).map(id => removeHand(p, id)).filter(Boolean);
          discarded.forEach(card => discard(r, card));
          if (!discarded.length) throw Error('Choose cards from your hand to discard');
          r.log.unshift(p.name + ' discards ' + discarded.length + ' card' + (discarded.length === 1 ? '' : 's') + '.');
          end(r);
        } else play(r, p, b.cardId, b.target);
        return json(res, 200, { ok: true });
      }
    }
    const cleanUrl = req.url.split('?')[0];
    const file = cleanUrl === '/' ? 'multiplayer.html' : decodeURIComponent(cleanUrl.slice(1));
    const full = path.join(root, file);
    if (!full.startsWith(root)) throw Error('bad path');
    const data = fs.readFileSync(full);
    const type = file.endsWith('.css') ? 'text/css' : file.endsWith('.js') ? 'text/javascript' : file.endsWith('.png') ? 'image/png' : file.endsWith('.mp3') ? 'audio/mpeg' : 'text/html';
    res.writeHead(200, { 'content-type': type });
    res.end(data);
  } catch (e) { json(res, 400, { error: e.message }); }
});
const port = process.env.PORT || 8790;
server.listen(port, '0.0.0.0', () => {
  const ips = Object.values(os.networkInterfaces()).flat().filter(x => x && x.family === 'IPv4' && !x.internal).map(x => x.address);
  console.log('Open http://localhost:' + port + '/multiplayer.html');
  ips.forEach(ip => console.log('LAN http://' + ip + ':' + port + '/multiplayer.html'));
});
