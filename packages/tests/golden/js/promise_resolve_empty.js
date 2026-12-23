const p = Promise.resolve();
console.log(Promise.resolve(p) === p);
const handler = p.then((value) => {
  console.log(value === undefined);
  throw new Error("handler");
});
console.log("sync");
try {
  await handler;
} catch (error) {
  console.log(error.message);
}
