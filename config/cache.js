const NodeCache = require("node-cache");

const cache = new NodeCache({
  stdTTL: 300,
  checkperiod: 60,
  useClones: false,
});

const invalidateByPrefix = (prefix) => {
  const keys = cache.keys().filter((key) => key.startsWith(prefix));
  if (keys.length > 0) {
    cache.del(keys);
  }
};

module.exports = cache;
module.exports.invalidateByPrefix = invalidateByPrefix;
