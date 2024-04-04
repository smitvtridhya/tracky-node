const mongoose = require("mongoose");

const notificationSchema = new mongoose.Schema(
    {
        user_id: { type: mongoose.Types.ObjectId },
        event_name: { type: String },
        message: { type: String },
        is_read: { type: Boolean, default: false },
        is_deleted: { type: Boolean, default: false },
    },
    { timestamps: true }
);

const Notification = mongoose.model("notification", notificationSchema);

module.exports = Notification;
