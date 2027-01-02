// Wave Live pure helpers — shared by renderer (window.WaveLiveCore) and tests (require).
(function (root, factory) {
  const api = factory();
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (root) root.WaveLiveCore = api;
})(typeof window !== 'undefined' ? window : null, function () {
  'use strict';
  const FEMALE = ['female','sonia','libby','maisie','hazel','susan','zira','aria','jenny','michelle','ana','emma','ava','joanna','salli','kendra','amy','nicole','catherine','heera','kalpana','veena','fiona','karen','moira','tessa','serena','allison','samantha','victoria','kate','stephanie'];
  const MALE = ['male','ryan','george','david','daniel','james','brian','christopher','eric','guy','justin','matthew','joey','russell','arthur','oliver','thomas','fred','alex','aaron','gordon','lee'];
  // Deterministic: female en-GB first, then any en-GB, then female English, then English.
  function pickVoice(voices) {
    const list = (voices || []).filter(v => v && v.name);
    if (!list.length) return null;
    const score = v => {
      const name = String(v.name).toLowerCase();
      const lang = String(v.lang || '').toLowerCase().replace('_', '-');
      let s = 0;
      if (lang === 'en-gb') s += 100; else if (lang.startsWith('en-')) s += 40; else if (lang === 'en') s += 30;
      if (FEMALE.some(f => name.includes(f))) s += 60;
      if (MALE.some(m => new RegExp('\\b' + m + '\\b').test(name))) s -= 80;
      if (/natural|neural|online/.test(name)) s += 8;
      if (v.default) s += 2;
      return s;
    };
    return [...list].sort((a, b) => score(b) - score(a) || String(a.name).localeCompare(String(b.name)))[0];
  }
  // Strip things that sound awful read aloud; code stays in the chat transcript.
  function cleanForSpeech(text) {
    let t = String(text || '');
    const hadCode = /```/.test(t);
    t = t.replace(/```[\s\S]*?```/g, ' ');
    t = t.replace(/`([^`]+)`/g, '$1');
    t = t.replace(/!\[([^\]]*)\]\([^)]*\)/g, '$1').replace(/\[([^\]]+)\]\([^)]*\)/g, '$1');
    t = t.replace(/^#{1,6}\s+/gm, '').replace(/[*_~]{1,3}([^*_~]+)[*_~]{1,3}/g, '$1');
    t = t.replace(/^\s*[-*+]\s+/gm, '').replace(/^\s*\d+[.)]\s+/gm, '');
    t = t.replace(/https?:\/\/\S+/g, 'a link');
    t = t.replace(/[⚠️✅🎙️🔊🔇📁🌐⚙🔄📎▶]/gu, ' ');
    t = t.replace(/\s+/g, ' ').trim();
    if (hadCode) t = (t ? t + ' ' : '') + "I've put the code in the chat for you.";
    return t;
  }
  // Sentence-sized chunks so speech starts fast and barge-in feels responsive.
  function chunkForSpeech(text, maxLen = 220) {
    const clean = cleanForSpeech(text);
    if (!clean) return [];
    const sentences = clean.match(/[^.!?…]+[.!?…]+["')\]]*\s*|[^.!?…]+$/g) || [clean];
    const out = [];
    for (let s of sentences) {
      s = s.trim(); if (!s) continue;
      while (s.length > maxLen) {
        let cut = s.lastIndexOf(' ', maxLen);
        if (cut < 40) cut = maxLen;
        out.push(s.slice(0, cut).trim()); s = s.slice(cut).trim();
      }
      if (s) out.push(s);
    }
    return out;
  }
  // RMS level from analyser byte time-domain data, 0..1.
  function rmsLevel(bytes) {
    if (!bytes || !bytes.length) return 0;
    let sum = 0;
    for (let i = 0; i < bytes.length; i++) { const v = (bytes[i] - 128) / 128; sum += v * v; }
    return Math.sqrt(sum / bytes.length);
  }
  // Barge-in needs sustained loud input, stricter while Wave itself is speaking
  // (speaker echo). Returns true once the streak requirement is met.
  function bargeInReady(level, streakMs, speaking) {
    const threshold = speaking ? 0.16 : 0.07;
    const needed = speaking ? 220 : 120;
    return level >= threshold && streakMs >= needed;
  }
  const FILLERS = {
    check: ['One moment, let me check that for you.','Hang on a sec, let me check that.','Give me a moment, I will look into that.','One sec, checking that now.'],
    think: ['Hmm, let me think about that.','Good question, give me a second.','Let me work that out.','Okay, thinking it through.'],
    quick: ['Got it.','Okay.','Right, one moment.','Yep, on it.']
  };
  function fillerFor(text, last='') {
    const t=String(text||'').toLowerCase();
    const kind=/\b(weather|time|date|news|price|when|where|who|what is|how much|check|look up|search)\b/.test(t)?'check'
      : /\b(why|how|explain|should|idea|write|make|build|code|help)\b/.test(t)||t.length>90?'think':'quick';
    const list=FILLERS[kind]; let pick=list[Math.floor(Math.random()*list.length)];
    if(pick===last&&list.length>1) pick=list[(list.indexOf(pick)+1)%list.length];
    return pick;
  }
  const BACKCHANNELS=['Mm-hm.','Yeah.','Okay.','Right.'];
  function backchannelFor(n=0){ return BACKCHANNELS[Math.abs(n)%BACKCHANNELS.length]; }
  // Faster endpointing: short pause after real speech ends the turn.
  function turnReady(now,lastLoud,speechStart){ return now-lastLoud>550 && now-speechStart>450; }
  const LIVE_SYSTEM = 'You are Wave in Live voice mode, having a spoken conversation. Reply like a person talking: short, natural sentences, usually 1-3 sentences unless asked for more. No markdown, no bullet lists, no code blocks unless the user explicitly asks for code (then keep the spoken part brief and put code in the chat). Never mention providers or models. If you did not catch something, say so and ask them to repeat it.';
  return { pickVoice, cleanForSpeech, chunkForSpeech, rmsLevel, bargeInReady, fillerFor, backchannelFor, turnReady, FILLERS, LIVE_SYSTEM };
});
