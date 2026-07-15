const mongoose = require('mongoose');

const ColumnSchema = new mongoose.Schema({
  title: { type: String, required: true, trim: true },
  boardId: { type: mongoose.Schema.Types.ObjectId, ref: 'Board', required: true },
  order: { type: Number, default: 0 } // Для сортировки колонок на фронтенде
}, { timestamps: true });

module.exports = mongoose.model('Column', ColumnSchema);