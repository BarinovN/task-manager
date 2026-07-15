const mongoose = require('mongoose');

const BoardSchema = new mongoose.Schema({
  title: { type: String, required: true, trim: true },
  owner: { type: mongoose.Schema.Types.ObjectId, required: true }, // ID из auth-service
  // ВАЖНОЕ ИСПРАВЛЕНИЕ: массив ID пользователей, имеющих доступ к доске
  allowedUsers: [{ type: mongoose.Schema.Types.ObjectId }] 
}, { timestamps: true });

module.exports = mongoose.model('Board', BoardSchema);