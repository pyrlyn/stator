// A method reached through a replaceable JS prototype answers an untyped value; its promise
// methods resolve by name at run time.
function Client(name) {
  this.name = name;
}
Client.prototype.load = function () {
  return Promise.resolve(this.name);
};
Client.prototype.fail = async function () {
  throw new Error('refused');
};

const client = new Client('stator');
client.load().then((value) => console.log('loaded', value));
client
  .fail()
  .catch((error) => {
    console.log('caught', error.message);
    return 5;
  })
  .finally(() => console.log('settled'))
  .then((value) => console.log('value', value));
