const mongoose = require('mongoose');

const GroupSchema = new mongoose.Schema({
  name: { type: String, required: true, unique: true, trim: true },
  leader: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true }, // Начальник группы
  members: [{ type: mongoose.Schema.Types.ObjectId, ref: 'User' }] // Подчиненные
}, { timestamps: true });

module.exports = mongoose.model('Group', GroupSchema);