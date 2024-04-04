const catchAsyncError = require("../helpers/catchAsyncError");
const notificationService = require("../services/notificationService");
const AppError = require("./../helpers/errorHandler");
const sendResponse = require("../utils/sendResponse");
const { returnMessage } = require("../utils/utils");

exports.readNotification = catchAsyncError(async (req, res, next) => {
    const notification = await notificationService.readNotification(req.body, req.user);

    if (typeof notification === "string") return next(new AppError(notification, 400));

    sendResponse(res, true, returnMessage("notificationRead"), notification, 200);
});

exports.getNotification = catchAsyncError(async (req, res, next) => {
    const notification = await notificationService.getNotification(req.user, req.body);

    if (typeof notification === "string") return next(new AppError(notification, 400));

    sendResponse(res, true, returnMessage("notificationFetched"), notification, 200);
});

exports.cronJobNotification = catchAsyncError(async (req, res, next) => {
    const notification = await notificationService.cronJobNotification(
        req.user,
        req.body
    );

    if (typeof notification === "string") return next(new AppError(notification, 400));

    sendResponse(res, true, returnMessage("notificationSend"), notification, 200);
});
