const base = require('../package.json').build;
const personal = require('./personal.json');
module.exports = {...base, ...personal, win: {...base.win, ...personal.win}};
