const colors = { red: '#ef4444', blue: '#3b82f6', green: '#22c55e', yellow: '#eab308', wild: '#8b5cf6' };
const organColors = ['red', 'blue', 'green', 'yellow'];
let S;
let selected = null;
let selectedDiscards = new Set();
let discardMode = false;
const $ = q => document.querySelector(q);

function makeDeck() {
  let d = [];
  let id = 0;
  const add = (type, color, sub) => d.push({ id: ++id, type, color, sub });
  for (const c of organColors) {
    for (let i = 0; i < 6; i++) add('organ', c);
    for (let i = 0; i < 4; i++) add('virus', c);
    for (let i = 0; i < 2; i++) add('evolvedVirus', c);
    for (let i = 0; i < 4; i++) add('medicine', c);
    for (let i = 0; i < 2; i++) add('evolved', c);
  }
  add('organ', 'wild');
  add('virus', 'wild');
  add('medicine', 'wild');
  for (let i = 0; i < 3; i++) {
    add('evolvedVirus', 'wild');
    add('evolved', 'wild');
  }
  ['steal', 'swap', 'spread', 'gloves', 'mistake', 'overtime', 'hazmat', 'quarantine', 'final', 'error'].forEach(t => {
    for (let i = 0; i < 3; i++) add('treatment', 'wild', t);
  });
  for (let i = 0; i < 2; i++) add('treatment', 'wild', 'trick');
  return shuffle(d);
}

function shuffle(a) { return [...a].sort(() => Math.random() - 0.5); }
function cap(s) { return s[0].toUpperCase() + s.slice(1); }
function current() { return S.players[S.turn]; }
function others() { return S.players.filter((_, i) => i !== S.turn); }
function cardColor(c) { return c.lockedColor || c.color; }
function organColor(o) { return o.lockedColor || (o.card.color === 'wild' ? null : o.card.color); }
function isImmune(o) { return o.meds >= 2; }
function isHealthy(o) { return !o.virus; }

function discardCard(c) {
  if (!c) return;
  delete c.lockedColor;
  S.discard.push(c);
}

function cardName(c) {
  if (c.type === 'treatment') return {
    steal: 'Organ Thief', swap: 'Transplant', spread: 'Contagion', gloves: 'Latex Gloves',
    mistake: 'Treatment Error', overtime: 'Overtime', hazmat: 'Hazmat Suit',
    quarantine: 'Quarantine', final: 'Final Decision', error: 'Medical Error', trick: 'Trick or Treat'
  }[c.sub];
  if (c.type === 'organ') return { red: 'Heart', blue: 'Brain', green: 'Stomach', yellow: 'Bone', wild: 'Wild Organ' }[c.color];
  if (c.type === 'evolved') return (c.color === 'wild' ? 'Wild' : cap(c.color)) + ' Evolved Medicine';
  if (c.type === 'evolvedVirus') return (c.color === 'wild' ? 'Wild' : cap(c.color)) + ' Evolved Virus';
  return (c.color === 'wild' ? 'Wild' : cap(c.color)) + ' ' + cap(c.type);
}

function cardImage(c) {
  if (c.type === 'organ') return 'images/' + c.color + '-organ.png';
  if (c.type === 'virus') return 'images/' + c.color + '-virus.png';
  if (c.type === 'evolvedVirus') return 'images/' + c.color + '-evolved-virus.png';
  if (c.type === 'medicine') return 'images/' + c.color + '-medicine.png';
  if (c.type === 'evolved') return 'images/' + c.color + '-evolved-medicine.png';
  if (c.type === 'treatment') {
    const treatmentImages = {
      steal: 'steal.png', swap: 'swap.png', spread: 'contagion.png', gloves: 'gloves.png',
      mistake: 'alien.png', overtime: 'overtime.png', hazmat: 'hazmat.png', quarantine: 'quarantine.png',
      final: 'final.png', error: 'error.png', trick: 'trick.png'
    };
    return treatmentImages[c.sub] ? 'images/' + treatmentImages[c.sub] : '';
  }
  return '';
}

function cardText(c) {
  if (c.type === 'organ') return 'Counts as one organ. Wild fills one missing color.';
  if (c.type === 'virus') return 'Infects matching organs. A second matching virus destroys the organ.';
  if (c.type === 'evolvedVirus') return 'Evolved infection. Normal medicine cannot cure it.';
  if (c.type === 'medicine') return 'Cures normal virus or protects a matching organ.';
  if (c.type === 'evolved') return 'Cures any matching virus or immunizes directly.';
  return {
    steal: 'Steal one non-immune organ you do not already match.',
    swap: 'Exchange one non-immune organ with another player.',
    spread: 'Move one virus to a matching healthy organ.',
    gloves: 'Choose a player. They discard their hand.',
    mistake: 'Swap your whole body with another player.',
    overtime: 'Take 2 extra actions. Cards refill after the turn ends.',
    hazmat: 'Reaction only: block another player when they target you.',
    quarantine: 'Remove one virus to the quarantine zone.',
    final: 'Choose a player. They discard their hand and skip next turn.',
    error: 'Swap your whole body with another player.', trick: 'Give Trick or Treat to a player. They cannot win until they help someone.'
  }[c.sub];
}

function start() {
  const count = Number($('#playerCount').value);
  S = { deck: makeDeck(), discard: [], quarantine: [], players: [], turn: 0, winner: null };
  for (let i = 1; i <= count; i++) S.players.push({ name: 'Player ' + i, hand: [], body: [] });
  for (const p of S.players) drawTo(p, 3);
  selected = null;
  $('#log').innerHTML = '';
  log('New ' + count + '-player game started.');
  render();
}

function draw() {
  if (!S.deck.length) {
    S.deck = shuffle(S.discard);
    S.discard = [];
    log('Discard reshuffled.');
  }
  return S.deck.pop();
}
function drawTo(p, n) { while (p.hand.length < n && (S.deck.length || S.discard.length)) p.hand.push(draw()); }
function cloneGame() { return JSON.parse(JSON.stringify(S)); }
function removeHandCardBySub(player, sub) {
  const i = player.hand.findIndex(c => c.type === 'treatment' && c.sub === sub);
  if (i < 0) return null;
  return player.hand.splice(i, 1)[0];
}
function askHazmat(player, reason) {
  if (!player.hand.some(c => c.type === 'treatment' && c.sub === 'hazmat')) return false;
  if (!confirm(player.name + ': use Hazmat Suit to block ' + reason + '?')) return false;
  discardCard(removeHandCardBySub(player, 'hazmat'));
  player.hazmatPenalty = true;
  log(player.name + ' uses Hazmat Suit.');
  return true;
}
function maybeFinalDecision(snapshot, playedCard, actorIndex) {
  for (let i = 0; i < S.players.length; i++) {
    const p = S.players[i];
    if (!p.hand.some(c => c.type === 'treatment' && c.sub === 'final')) continue;
    if (!confirm(p.name + ': use Final Decision to cancel ' + cardName(playedCard) + '?')) continue;
    const cancelerIndex = i;
    const cancelerName = p.name;
    S = snapshot;
    const actor = S.players[actorIndex];
    const canceler = S.players[cancelerIndex];
    const playedInHand = actor.hand.findIndex(c => c.id === playedCard.id);
    if (playedInHand >= 0) actor.hand.splice(playedInHand, 1);
    const finalCard = removeHandCardBySub(canceler, 'final');
    discardCard(playedCard);
    discardCard(finalCard);
    selected = null;
    log(cancelerName + ' cancels ' + cardName(playedCard) + ' with Final Decision.');
    render();
    return true;
  }
  return false;
}

function ownedColors(player, exceptOrgan) {
  return new Set(player.body.filter(o => o !== exceptOrgan).map(organColor).filter(Boolean));
}
function possibleOrganColors(player, organ, exceptOrgan) {
  const fixed = organColor(organ);
  if (fixed) return [fixed];
  const owned = ownedColors(player, exceptOrgan || organ);
  return organColors.filter(c => !owned.has(c));
}
function canReceiveOrgan(player, organ, outgoing) {
  const fixed = organColor(organ);
  const owned = ownedColors(player, outgoing);
  if (fixed) return !owned.has(fixed);
  return organColors.some(c => !owned.has(c));
}
function canPlayOrgan(player, card) {
  const temp = { card, virus: null, meds: 0, lockedColor: null };
  return canReceiveOrgan(player, temp, null);
}
function resolveTargetColor(card, player, organ) {
  const cc = cardColor(card);
  const oc = organColor(organ);
  if (oc) return cc === 'wild' || cc === oc ? oc : null;
  const possible = possibleOrganColors(player, organ);
  if (cc === 'wild') return possible[0] || null;
  return possible.includes(cc) ? cc : null;
}
function cardMatchesOrgan(card, player, organ) { return Boolean(resolveTargetColor(card, player, organ)); }

function canTargetOrganCard(card, player, organ) {
  if (!cardMatchesOrgan(card, player, organ)) return false;
  if ((card.type === 'virus' || card.type === 'evolvedVirus') && player === current()) return false;
  if ((card.type === 'virus' || card.type === 'evolvedVirus') && isImmune(organ)) return false;
  if (card.type === 'medicine') {
    if ((card.type === 'medicine' || card.type === 'evolved') && player !== current() && current().trick !== true) return false;
    if (organ.virus && organ.virus.type === 'evolvedVirus') return false;
    return Boolean(organ.virus) || organ.meds < 2;
  }
  if (card.type === 'evolved') {
    if (player !== current() && current().trick !== true) return false;
    return Boolean(organ.virus) || organ.meds < 2;
  }
  return true;
}

function removeSelectedCard() {
  const p = current();
  const i = p.hand.findIndex(x => x.id === selected);
  if (i < 0) return null;
  return p.hand.splice(i, 1)[0];
}

function playSelected() {
  if (!selected || S.winner) return;
  const p = current();
  const c = p.hand.find(x => x.id === selected);
  if (!c) return;
  if (c.type === 'organ') {
    if (!canPlayOrgan(p, c)) { log(p.name + ' cannot add another matching organ.'); return; }
    const snapshot = cloneGame();
    const actorIndex = S.turn;
    const played = removeSelectedCard();
    p.body.push({ card: played, virus: null, meds: 0, lockedColor: null });
    log(p.name + ' adds ' + cardName(played) + '.');
    if (maybeFinalDecision(snapshot, played, actorIndex)) return;
    return endTurn();
  }
  if (c.type === 'treatment') return playTreatment(c);
  chooseOrganTarget(c);
}

function discardSelected() {
  if (S.winner) return;
  const p = current();
  const ids = selectedDiscards.size ? [...selectedDiscards] : (selected ? [selected] : []);
  if (!ids.length) return;
  const overtimeActive = p.extraPlays > 0 || p.overtimeStarting;
  if (overtimeActive) {
    if (ids.length !== 1) { log('During Overtime choose only 1 card to discard.'); return; }
  }
  const limit = overtimeActive ? 1 : 3;
  ids.slice(0, limit).forEach(id => { selected = id; discardCard(removeSelectedCard()); });
  selected = null;
  selectedDiscards.clear();
  discardMode = false;
  log(p.name + ' discards ' + (overtimeActive ? '1 card' : Math.min(ids.length, 3) + ' card' + (Math.min(ids.length, 3) === 1 ? '' : 's')) + '.');
  endTurn();
}

function chooseOrganTarget(c) {
  const targets = [];
  S.players.forEach(player => player.body.forEach((o, i) => {
    if (canTargetOrganCard(c, player, o)) targets.push({ player, i, o });
  }));
  openPick('Choose target for ' + cardName(c), cardText(c), targets, t => applyOrganCard(c, t));
}

function lockWildcard(card, player, organ, color) {
  if (card.color === 'wild') card.lockedColor = color;
  if (organ.card.color === 'wild' && !organ.lockedColor) organ.lockedColor = color;
}

function destroyOrgan(player, index, playedCard) {
  const [organ] = player.body.splice(index, 1);
  discardCard(organ.card);
  discardCard(organ.virus);
  discardCard(playedCard);
  log(player.name + "'s infected organ is destroyed.");
}

function applyOrganCard(c, t) {
  const p = current();
  const snapshot = cloneGame();
  const actorIndex = S.turn;
  const played = removeSelectedCard();
  const o = t.o;
  const targetColor = resolveTargetColor(c, t.player, o);

  if (t.player !== p && (c.type === 'virus' || c.type === 'evolvedVirus') && askHazmat(t.player, cardName(c))) {
    discardCard(played);
    return endTurn();
  }
  if (c.type === 'virus') {
    if (o.meds > 0) {
      o.meds -= 1;
      discardCard(played);
      log('Virus removes one medicine.');
    } else if (o.virus) {
      destroyOrgan(t.player, t.i, played);
    } else {
      lockWildcard(played, t.player, o, targetColor);
      o.virus = played;
      log(cardName(played) + ' infects ' + t.player.name + '.');
    }
  }

  if (c.type === 'evolvedVirus') {
    if (o.meds > 0) {
      o.meds -= 1;
      discardCard(played);
      log('Evolved Virus removes one medicine dose.');
    } else if (o.virus) {
      destroyOrgan(t.player, t.i, played);
    } else {
      lockWildcard(played, t.player, o, targetColor);
      o.virus = played;
      log(cardName(played) + ' infects ' + t.player.name + '.');
    }
  }

  if (c.type === 'medicine') {
    if (o.virus) {
      discardCard(o.virus);
      o.virus = null;
      log('Medicine cures a normal infection.');
    } else {
      o.meds = Math.min(2, o.meds + 1);
      log(o.meds === 2 ? 'Organ is immunized.' : 'Organ is vaccinated.');
    }
    if (t.player !== p && p.trick) { p.trick = false; t.player.trick = true; log('Trick or Treat passes to ' + t.player.name + '.'); }
    discardCard(played);
  }

  if (c.type === 'evolved') {
    if (o.virus) {
      discardCard(o.virus);
      o.virus = null;
      o.meds = Math.max(o.meds, 1);
      log('Experimental Medicine cures and protects the organ.');
    } else {
      o.meds = 2;
      log('Experimental Medicine immunizes the organ.');
    }
    discardCard(played);
  }

  endTurn();
}

function playTreatment(c) {
  const me = current();
  if (c.sub === 'trick') return playTrickOrTreat(c);
  if (c.sub === 'gloves') return finishTreatment(() => {
    others().forEach(target => {
      if (askHazmat(target, 'Latex Gloves')) return;
      target.hand.forEach(discardCard);
      target.hand = [];
      target.gloved = true;
    });
  }, 'Latex Gloves affects every other player.');
  if (c.sub === 'overtime') return finishTreatment(() => { me.extraPlays = 2; me.overtimeStarting = true; }, me.name + ' works overtime: take 2 extra actions. Cards refill after the turn ends.');
  if (c.sub === 'hazmat') { log('Hazmat Suit can only be used as a reaction when another player targets you.'); return; }
  if (c.sub === 'mistake' || c.sub === 'error') return pickPlayer(cardName(c), others(), target => finishTreatment(() => {
    if (askHazmat(target, cardName(c))) return;
    [me.body, target.body] = [target.body, me.body];
  }, me.name + ' swaps all organs with another player.'));
  if (c.sub === 'final') return pickPlayer('Final Decision', others(), target => finishTreatment(() => {
    target.hand.forEach(discardCard); target.hand = []; target.skipTurn = true;
  }, target.name + ' discards their hand and will skip their next turn.'));
  if (c.sub === 'quarantine') {
    const targets = [];
    S.players.forEach(player => player.body.forEach((o, i) => { if (o.virus) targets.push({ player, i, o }); }));
    return openPick('Quarantine', 'Choose one infected organ.', targets, t => finishTreatment(() => {
      S.quarantine.push(t.o.virus);
      t.o.virus = null;
    }, 'A virus is moved to quarantine.'));
  }
  if (c.sub === 'steal') {
    const targets = [];
    others().forEach(player => player.body.forEach((o, i) => {
      if (!isImmune(o) && canReceiveOrgan(me, o, null)) targets.push({ player, i, o });
    }));
    return openPick('Steal an organ', 'Choose a non-immune organ you do not already match.', targets, t => finishTreatment(() => {
      me.body.push(t.player.body.splice(t.i, 1)[0]);
    }, me.name + ' steals from ' + t.player.name + '.'));
  }
  if (c.sub === 'swap') {
    const mine = me.body.map((o, i) => ({ player: me, i, o })).filter(t => !isImmune(t.o));
    return openPick('Transplant', 'Choose one of your non-immune organs.', mine, a => {
      const theirs = [];
      others().forEach(player => player.body.forEach((o, i) => {
        if (!isImmune(o) && canReceiveOrgan(me, o, a.o) && canReceiveOrgan(player, a.o, o)) theirs.push({ player, i, o });
      }));
      openPick('Transplant', 'Choose another player organ.', theirs, b => finishTreatment(() => {
        [me.body[a.i], b.player.body[b.i]] = [b.player.body[b.i], me.body[a.i]];
      }, me.name + ' swaps organs with ' + b.player.name + '.'));
    });
  }
  if (c.sub === 'spread') {
    const sources = [];
    me.body.forEach((o, i) => { if (o.virus) sources.push({ player: me, i, o }); });
    return openPick('Contagion', 'Choose one virus to move.', sources, source => {
      const virus = source.o.virus;
      const targets = [];
      others().forEach(player => player.body.forEach((o, i) => {
        if (!o.virus && o.meds === 0 && cardMatchesOrgan(virus, player, o)) targets.push({ player, i, o });
      }));
      openPick('Contagion', 'Choose a healthy matching target organ.', targets, target => finishTreatment(() => {
        const color = resolveTargetColor(virus, target.player, target.o);
        if (target.o.card.color === 'wild' && !target.o.lockedColor) target.o.lockedColor = color;
        target.o.virus = virus;
        source.o.virus = null;
      }, me.name + ' moves one virus with Contagion.'));
    });
  }
}

function pickPlayer(title, players, cb) { openPick(title, 'Choose a player.', players.map(player => ({ player, label: player.name })), t => cb(t.player)); }

function playTrickOrTreat(c, blockedTargets = []) {
  const blocked = new Set(blockedTargets);
  const choices = others().filter(player => !blocked.has(player));
  if (!choices.length) {
    const snapshot = cloneGame();
    const actorIndex = S.turn;
    const played = removeSelectedCard();
    discardCard(played);
    log('Trick or Treat has no other valid target and is discarded.');
    if (maybeFinalDecision(snapshot, played, actorIndex)) return;
    return endTurn();
  }
  return pickPlayer('Trick or Treat', choices, target => {
    if (askHazmat(target, 'Trick or Treat')) {
      log(target.name + ' blocks Trick or Treat. Choose another player.');
      return playTrickOrTreat(c, blockedTargets.concat(target));
    }
    const snapshot = cloneGame();
    const actorIndex = S.turn;
    const played = removeSelectedCard();
    S.players.forEach(p => { p.trick = false; if (p.trickCardFloating) p.trickCardFloating = false; });
    target.trick = true;
    discardCard(played);
    log(target.name + ' receives Trick or Treat and cannot win until helping someone.');
    if (maybeFinalDecision(snapshot, played, actorIndex)) return;
    endTurn();
  });
}

function finishTreatment(effect, msg) {
  const snapshot = cloneGame();
  const actorIndex = S.turn;
  const played = removeSelectedCard();
  effect();
  discardCard(played);
  log(msg);
  if (maybeFinalDecision(snapshot, played, actorIndex)) return;
  endTurn();
}

function endTurn() {
  selected = null;
  selectedDiscards.clear();
  checkWin();
  if (!S.winner) {
    const active = current();
    if (active.overtimeStarting) {
      active.overtimeStarting = false;
      log(active.name + ' has 2 Overtime actions: play or discard each action.');
      render();
      return;
    }
    if (active.extraPlays > 0) {
      active.extraPlays--;
      if (active.extraPlays > 0) {
        log(active.name + ' has ' + active.extraPlays + ' Overtime action left.');
        render();
        return;
      }
    }
    drawTo(current(), 3);
    let checked = 0;
    do {
      S.turn = (S.turn + 1) % S.players.length;
      if (current().gloved) {
        drawTo(current(), 3);
        log(current().name + ' draws 3 after Latex Gloves, then skips this turn.');
        current().gloved = false;
        checked += 1;
        continue;
      }
      if (current().skipTurn) {
        log(current().name + ' skips this turn.');
        current().skipTurn = false;
        checked += 1;
        continue;
      }
      break;
    } while (checked < S.players.length);
    drawTo(current(), 3);
  }
  render();
}

function checkWin() {
  for (const p of S.players) {
    if (p.trick) continue;
    const fixed = new Set(p.body.filter(isHealthy).map(organColor).filter(Boolean));
    const wilds = p.body.filter(o => isHealthy(o) && !organColor(o)).length;
    if (fixed.size + Math.min(wilds, 4 - fixed.size) >= 4) S.winner = p.name;
  }
}

function openPick(title, text, items, cb) {
  $('#modalTitle').textContent = title;
  $('#modalText').textContent = items.length ? text : 'No valid target. Close and choose another card.';
  $('#choices').innerHTML = '';
  if (!items.length) items = [{ label: 'Close', close: true }];
  items.forEach(t => {
    const b = document.createElement('button');
    if (t.o) { const organImg = cardImage(t.o.card); const virusImg = t.o.virus ? cardImage(t.o.virus) : ''; b.innerHTML = '<div class="artWrap">' + (organImg ? '<img class="cardImg" src="' + organImg + '">' : '') + (virusImg ? '<img class="virusBadge" src="' + virusImg + '">' : '') + '</div><b>' + (t.label || (t.player.name + ': ' + cardName(t.o.card))) + '</b><span>' + (t.o.virus ? cardName(t.o.virus) : (t.o.meds >= 2 ? 'Immune' : t.o.meds ? 'Vaccinated' : 'Healthy')) + '</span>'; } else { b.textContent = t.label || (t.player.name + ': ' + cardName(t.o.card)); }
    b.onclick = () => { $('#modal').style.display = 'none'; if (!t.close) cb(t); };
    $('#choices').appendChild(b);
  });
  $('#modal').style.display = 'grid';
}

function render() {
  const p = current();
  $('#status').textContent = S.winner ? S.winner + ' wins!' : p.name + "'s turn" + ((p.extraPlays || p.overtimeStarting) ? ' - Overtime' : '');
  $('#deckInfo').textContent = 'Deck ' + S.deck.length + ' | Discard ' + S.discard.length + ' | Quarantine ' + S.quarantine.length;
  $('#handTitle').textContent = S.winner ? 'Game over' : p.name + "'s hand";
  $('#playBtn').disabled = !selected || S.winner;
  $('#discardBtn').disabled = ((discardMode ? selectedDiscards.size === 0 : !selected) || selectedDiscards.size > ((p.extraPlays || p.overtimeStarting) ? 1 : 3) || S.winner);
  $('#discardModeBtn').textContent = discardMode ? 'Discard Mode: On' : 'Discard Mode';
  $('#discardModeBtn').classList.toggle('danger', discardMode);
  $('#players').innerHTML = S.players.map((pl, pi) => '<section class="zone ' + (pi === S.turn && !S.winner ? 'active' : '') + '"><div class="row"><h2>' + pl.name + '</h2><b>' + pl.hand.length + ' cards' + (pl.trick ? ' | trick' : '') + '</b></div><div class="body">' + pl.body.map(o => organHTML(o, pl)).join('') + '</div></section>').join('');
  $('#hand').innerHTML = (S.winner ? [] : p.hand).map(cardHTML).join('');
  document.querySelectorAll('[data-hand]').forEach(el => el.onclick = ev => { const id = Number(el.dataset.hand); const maxDiscards = (p.extraPlays || p.overtimeStarting) ? 1 : 3; if (discardMode || ev.shiftKey || ev.ctrlKey || ev.metaKey) { if (selectedDiscards.has(id)) selectedDiscards.delete(id); else if (selectedDiscards.size < maxDiscards) selectedDiscards.add(id); selected = null; } else { selectedDiscards.clear(); selected = id; } render(); });
}

function cardHTML(c) {
  const img = cardImage(c);
  return '<article class="card ' + ((selected === c.id || selectedDiscards.has(c.id)) ? 'selected' : '') + '" data-hand="' + c.id + '" style="--c:' + colors[cardColor(c)] + '"><small>' + c.type + '</small>' + (img ? '<img class="cardImg" src="' + img + '" alt="' + cardName(c) + '">' : '') + '<b>' + cardName(c) + '</b><p>' + cardText(c) + '</p></article>';
}
function organHTML(o, owner) {
  const state = o.virus ? 'infected' : o.meds >= 2 ? 'immune' : o.meds ? 'vaccinated' : '';
  const label = o.virus ? 'infected' : o.meds >= 2 ? 'immunized' : o.meds ? 'vaccinated' : 'healthy';
  const colorLabel = organColor(o) ? cap(organColor(o)) : 'Wild';
  const detail = o.virus ? cardName(o.virus) : o.meds ? o.meds + ' medicine' : colorLabel;
  const img = cardImage(o.card);
  const virusImg = o.virus ? cardImage(o.virus) : '';
  const medicineColor = organColor(o) || o.card.color;
  const medicineImg = o.meds && !o.virus ? 'images/' + medicineColor + '-medicine.png' : '';
  return '<article class="card organ ' + state + '" style="--c:' + colors[organColor(o) || o.card.color] + '"><small>' + label + '</small><div class="artWrap">' + (img ? '<img class="cardImg" src="' + img + '" alt="' + cardName(o.card) + '">' : '') + (virusImg ? '<img class="virusBadge" src="' + virusImg + '" alt="' + cardName(o.virus) + '">' : '') + (medicineImg ? '<img class="medicineBadge" src="' + medicineImg + '" alt="medicine"><span class="doseBadge">' + o.meds + '</span>' : '') + '</div><b>' + cardName(o.card) + '</b><p>' + detail + '</p></article>';
}
function log(m) { $('#log').insertAdjacentHTML('afterbegin', '<p>' + m + '</p>'); }

$('#newBtn').onclick = start;
$('#playBtn').onclick = playSelected;
$('#discardBtn').onclick = discardSelected;
$('#discardModeBtn').onclick = () => { discardMode = !discardMode; selected = null; selectedDiscards.clear(); render(); };
start();
