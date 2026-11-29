'use strict';
const cfg = require('../config');
const impl = cfg.classifier === 'ai' ? require('./ai') : require('./keywords');
module.exports = { classify: impl.classify, applyAsync: impl.applyAsync || null, name: cfg.classifier };
