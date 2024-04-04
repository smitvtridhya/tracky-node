const adminRoute = require("express").Router();
const {
    login,
    forgetPassword,
    resetPassword,
    resendEmail,
    getAdminById,
    editAdmin,
    StaffresetPassword,
} = require("../controllers/admin.controller");

const {
    readNotification,
    getNotification,
} = require("../controllers/notificationController");

const { Adminprotect } = require("../middlewares/adminMiddleware");

adminRoute.post("/login", login);
adminRoute.post("/forgetPassword", forgetPassword);
adminRoute.post("/resetPassword", resetPassword);
adminRoute.post("/StaffresetPassword", StaffresetPassword);
adminRoute.post("/resendEmail", resendEmail);
adminRoute.use(Adminprotect);
adminRoute.get("/fetch", getAdminById);
adminRoute.put("/edit", editAdmin);

// this route is used for Notification read
adminRoute.post("/notification/list", getNotification);
adminRoute.post("/notification/read", readNotification);

module.exports = adminRoute;
