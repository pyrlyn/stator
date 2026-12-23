function read(s) {
  try { s[0] = 'changed'; } catch (e) { console.log(e.name); }
  try { s.raw[0] = 'changed'; } catch (e) { console.log(e.name); }
  try { s.raw = []; } catch (e) { console.log(e.name); }
  try { s.push('changed'); } catch (e) { console.log(e.name); }
  try { s.raw.unshift('changed'); } catch (e) { console.log(e.name); }
  try { delete s.raw; } catch (e) { console.log(e.name); }
  try { delete s[0]; } catch (e) { console.log(e.name); }
  try { s.length = 0; } catch (e) { console.log(e.name); }
  try { s.raw.splice(0, 1); } catch (e) { console.log(e.name); }
  try { s.reverse(); } catch (e) { console.log(e.name); }
  console.log(delete s.absent, s, s.raw);
}
read`original${1}tail`;
export {};
