function read(s) {
  try { s[0] = 'changed'; } catch (e) { console.log(e.name); }
  try { s.raw[0] = 'changed'; } catch (e) { console.log(e.name); }
  try { s.raw = []; } catch (e) { console.log(e.name); }
  try { s.push('changed'); } catch (e) { console.log(e.name); }
  try { s.raw.unshift('changed'); } catch (e) { console.log(e.name); }
  console.log(s, s.raw);
}
read`original`;
export {};
