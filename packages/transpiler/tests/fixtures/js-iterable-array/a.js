const sequence = {
  [Symbol.iterator]() {
    let i = 0;
    return { next() { return { done: i >= 3, value: i++ }; } };
  },
};
/** @type {readonly number[]} */
const wrong = sequence;
/** @type {Promise<number[]>} */
const ok = Promise.all(sequence);
