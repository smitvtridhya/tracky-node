const Admin = require("../models/adminSchema");
const { eventEmitter } = require("../socket");
const Notification = require("../models/notificationSchema");
const User = require("../models/userSchema");
const moment = require("moment");
const logger = require("../logger");
const { returnMessage } = require("../utils/utils");
const stripe = require("stripe")(process.env.STRIPE_SECRET_KEY);

function capitalizeFirstLetter(str) {
    return str.charAt(0).toUpperCase() + str.slice(1);
}

// Send Notification
const sendNotification = async (payload, id) => {
    try {
        const with_unread_count = async (notification_data, user_id) => {
            const un_read_count = await Notification.countDocuments({
                user_id: user_id,
                is_read: false,
            });

            return {
                notification: notification_data,
                un_read_count: un_read_count,
            };
        };

        const user = await User.findById(id).lean();
        user.first_name = capitalizeFirstLetter(user.first_name);
        user.last_name = capitalizeFirstLetter(user.last_name);

        const admin = await Admin.findOne({}).lean();

        const createAndEmitNotification = async (userId, messageType) => {
            const notification = await Notification.create({
                user_id: userId,
                message: messageType,
            });

            eventEmitter(
                "NOTIFICATION",
                await with_unread_count(notification, userId),
                userId
            );
        };

        let message;

        if (payload === "googleSignSuccess") {
            let newMessage = `Welcome to the Tracky ${
                user.first_name + " " + user.last_name
            }.`;
            await createAndEmitNotification(id, newMessage);

            message = `${
                user.first_name + " " + user.last_name
            } new user registered suceessfully.`;
            await createAndEmitNotification(admin._id, message);
        } else if (payload === "appleSignSuccess") {
            let newMessage = `Welcome to the Tracky ${
                user.first_name + " " + user.last_name
            }.`;
            await createAndEmitNotification(id, newMessage);

            message = `${
                user.first_name + " " + user.last_name
            } new user registered suceessfully.`;
            await createAndEmitNotification(admin._id, message);
        } else if (payload === "newUserRegisterSuccess") {
            let newMessage = `Welcome to the Tracky ${
                user.first_name + " " + user.last_name
            }.`;
            await createAndEmitNotification(id, newMessage);

            message = `${
                user.first_name + " " + user.last_name
            } new user registered suceessfully.`;
            await createAndEmitNotification(admin._id, message);
        } else if (payload === "userDeletedSuccess") {
            message = `${
                user.first_name + " " + user.last_name
            } user is deleted the account.`;
            await createAndEmitNotification(admin._id, message);
        } else if (payload === "ChangePasswordSuccess") {
            message = `Your Password changed successfully.`;
            await createAndEmitNotification(id, message);
        } else if (payload === "paymentSuccess") {
            let newMessage = `Your Onboard process is completed successfully with payment.`;
            await createAndEmitNotification(id, newMessage);

            message = `${
                user.first_name + " " + user.last_name
            } Onboarded successfully with payment.`;
            await createAndEmitNotification(admin._id, message);
        } else if (payload === "planChangedSuccess") {
            let newMessage = `Your plan changed successfully with payment.`;
            await createAndEmitNotification(id, newMessage);

            message = `${
                user.first_name + " " + user.last_name
            } changed there plan successfully with payment.`;
            await createAndEmitNotification(admin._id, message);
        } else if (payload === "freeTrialEnd") {
            message = `Your free trial period is ending tomorrow.`;
            await createAndEmitNotification(id, message);
        } else if (payload === "subEndBeforeThreeDay") {
            message = `Your subscription is ending after three days.`;
            await createAndEmitNotification(id, message);
        } else if (payload === "subEndBeforeTwoDay") {
            message = `Your subscription is ending after two days.`;
            await createAndEmitNotification(id, message);
        } else if (payload === "subEndBeforeOneDay") {
            message = `Your subscription is ending tomorrow.`;
            await createAndEmitNotification(id, message);
        } else if (payload === "subEndDay") {
            message = `Your subscription is ending today.`;
            await createAndEmitNotification(id, message);
        }

        return;
    } catch (error) {
        logger.error(`Error while send notification: ${error.message}`);
        return error?.message;
    }
};

// Get Notifications
const getNotification = async (user, searchObj) => {
    try {
        const { skip, limit } = searchObj;
        const notifications = await Notification.find({
            user_id: user._id,
        })
            .sort({ createdAt: -1, is_read: -1 })
            // .skip(skip)
            .limit(limit);
        const totalCount = await Notification.find({
            user_id: user._id,
        }).countDocuments();
        const un_read_count = await Notification.find({
            user_id: user._id,
            is_read: false,
        }).countDocuments();
        return {
            notificationList: notifications,
            un_read_count: un_read_count,
            totalCount: totalCount,
        };
    } catch (error) {
        logger.error(`Error while get notification: ${error.message}`);
        return throwError(error?.message, error?.statusCode);
    }
};

// Read Notifications
const readNotification = async (payload, user) => {
    try {
        const { notification_id } = payload;

        if (notification_id === "all") {
            await Notification.updateMany(
                {
                    user_id: user._id,
                },
                {
                    is_read: true,
                },
                { new: true }
            );
        } else {
            await Notification.findOneAndUpdate(
                {
                    _id: notification_id,
                    user_id: user._id,
                },
                {
                    is_read: true,
                },
                { new: true, useFindAndModify: false }
            );
        }

        return;
    } catch (error) {
        logger.error(`Error while read notification: ${error.message}`);
        return error?.message;
    }
};

// Daily 12:05AM Start this for send notification.
const cronJobNotification = async () => {
    try {
        const user = await User.find({
            is_deleted: false,
            subscription_id: { $exists: true },
        });

        if (user.length === 0) {
            return returnMessage("userNotFound");
        }

        for (const item of user) {
            try {
                const fetchSubcription = await stripe.subscriptions.retrieve(
                    item.subscription_id
                );

                if (fetchSubcription) {
                    const currentDate = moment();
                    // console.log("currentDate.....", currentDate.format("YYYY-MM-DD"));

                    const trialEndDate = moment.unix(fetchSubcription.trial_end);
                    const trialEndDateOnlyDate = trialEndDate.format("YYYY-MM-DD");
                    // console.log("trialEndDateOnlyDate..", trialEndDateOnlyDate);

                    if (trialEndDateOnlyDate >= currentDate.format("YYYY-MM-DD")) {
                        const endDate = trialEndDate.clone().subtract(1, "days");
                        // console.log("endDate......", endDate.format("YYYY-MM-DD"));

                        if (
                            endDate.format("YYYY-MM-DD") ===
                            currentDate.format("YYYY-MM-DD")
                        ) {
                            const action_name = "freeTrialEnd";
                            await sendNotification(action_name, item._id);
                        } else {
                            continue;
                        }
                    } else if (fetchSubcription.current_period_end) {
                        const subscriptionEndDate = moment.unix(
                            fetchSubcription.current_period_end
                        );
                        // console.log(
                        //     "subEndDate",
                        //     subscriptionEndDate.format("YYYY-MM-DD")
                        // );

                        // Calculate subscription end date before 3 days
                        const subEndBeforeThreeDays = subscriptionEndDate
                            .clone()
                            .subtract(3, "days");
                        // console.log(
                        //     "subEndBeforeThreeDays......",
                        //     subEndBeforeThreeDays.format("YYYY-MM-DD")
                        // );

                        // Calculate subscription end date before 2 days
                        const subEndBeforeTwoDays = subscriptionEndDate
                            .clone()
                            .subtract(2, "days");
                        // console.log(
                        //     "subEndBeforeTwoDays......",
                        //     subEndBeforeTwoDays.format("YYYY-MM-DD")
                        // );

                        // Calculate subscription end date before 1 day
                        const subEndBeforeOneDay = subscriptionEndDate
                            .clone()
                            .subtract(1, "days");
                        // console.log(
                        //     "subEndBeforeOneDay......",
                        //     subEndBeforeOneDay.format("YYYY-MM-DD")
                        // );

                        if (
                            subEndBeforeThreeDays.format("YYYY-MM-DD") ===
                            currentDate.format("YYYY-MM-DD")
                        ) {
                            const action_name = "subEndBeforeThreeDay";
                            await sendNotification(action_name, item._id);
                        } else if (
                            subEndBeforeTwoDays.format("YYYY-MM-DD") ===
                            currentDate.format("YYYY-MM-DD")
                        ) {
                            const action_name = "subEndBeforeTwoDay";
                            await sendNotification(action_name, item._id);
                        } else if (
                            subEndBeforeOneDay.format("YYYY-MM-DD") ===
                            currentDate.format("YYYY-MM-DD")
                        ) {
                            const action_name = "subEndBeforeOneDay";
                            await sendNotification(action_name, item._id);
                        } else if (
                            subscriptionEndDate.format("YYYY-MM-DD") ===
                            currentDate.format("YYYY-MM-DD")
                        ) {
                            const action_name = "subEndDay";
                            await sendNotification(action_name, item._id);
                        } else {
                            continue;
                        }
                    } else {
                        return;
                    }
                }
            } catch (error) {
                continue;
            }
        }
        return;
    } catch (error) {
        logger.error(`Error while sending notification: ${error.message}`);
        return error?.message;
    }
};

// const cronJobNotification = async () => {
//     try {
//         const user = await User.find({
//             is_deleted: false,
//             subscription_id: { $exists: true },
//         });

//         if (user.length === 0) {
//             return returnMessage("userNotFound");
//         }

//         for (const item of user) {
//             const fetchSubcription = await stripe.subscriptions.retrieve(
//                 "sub_1P1mxTChuAbH8fIm5wg2YYNf"
//             );

//             if (fetchSubcription) {
//                 const currentDate = new Date();
//                 console.log(
//                     "currentDate.....",
//                     currentDate.toISOString().substring(0, 10)
//                 );

//                 const trialEndDate = new Date(fetchSubcription.trial_end * 1000);
//                 const trialEndDateOnlyDate = trialEndDate.toISOString().substring(0, 10);
//                 console.log("trialEndDateOnlyDate..", trialEndDateOnlyDate);

//                 if (trialEndDateOnlyDate >= currentDate.toISOString().substring(0, 10)) {
//                     const endDate = new Date(trialEndDateOnlyDate);
//                     endDate.setDate(endDate.getDate() - 1);
//                     console.log("endDate......", endDate.toISOString().substring(0, 10));

//                     if (
//                         endDate.toISOString().substring(0, 10) ===
//                         currentDate.toISOString().substring(0, 10)
//                     ) {
//                         const action_name = "freeTrialEnd";
//                         await sendNotification(action_name, item._id);
//                     } else {
//                         console.log("Trial period is running.");
//                     }
//                 } else if (fetchSubcription.current_period_end) {
//                     console.log("object.....", fetchSubcription);
//                     const subscriptionEndDate = new Date(
//                         fetchSubcription.current_period_end * 1000
//                     );
//                     console.log(
//                         "subEndDate",
//                         subscriptionEndDate.toISOString().substring(0, 10)
//                     );

//                     // Calculate subscription end date before 3 days
//                     const subEndBeforeThreeDays = new Date(subscriptionEndDate);
//                     subEndBeforeThreeDays.setDate(subEndBeforeThreeDays.getDate() - 3);
//                     console.log("subEndBeforeThreeDays......", subEndBeforeThreeDays);

//                     // Calculate subscription end date before 2 days
//                     const subEndBeforeTwoDays = new Date(subscriptionEndDate);
//                     subEndBeforeTwoDays.setDate(subEndBeforeTwoDays.getDate() - 2);
//                     console.log("subEndBeforeTwoDays......", subEndBeforeTwoDays);

//                     // Calculate subscription end date before 1 day
//                     const subEndBeforeOneDay = new Date(subscriptionEndDate);
//                     subEndBeforeOneDay.setDate(subEndBeforeOneDay.getDate() - 1);
//                     console.log("subEndBeforeOneDay......", subEndBeforeOneDay);

//                     if (
//                         subEndBeforeThreeDays.toISOString().substring(0, 10) ===
//                         currentDate.toISOString().substring(0, 10)
//                     ) {
//                         const action_name = "subEndBeforeThreeDay";
//                         await sendNotification(action_name, item._id);
//                     } else if (
//                         subEndBeforeTwoDays.toISOString().substring(0, 10) ===
//                         currentDate.toISOString().substring(0, 10)
//                     ) {
//                         const action_name = "subEndBeforeTwoDay";
//                         await sendNotification(action_name, item._id);
//                     } else if (
//                         subEndBeforeOneDay.toISOString().substring(0, 10) ===
//                         currentDate.toISOString().substring(0, 10)
//                     ) {
//                         const action_name = "subEndBeforeOneDay";
//                         await sendNotification(action_name, item._id);
//                     } else if (
//                         subscriptionEndDate.toISOString().substring(0, 10) ===
//                         currentDate.toISOString().substring(0, 10)
//                     ) {
//                         const action_name = "subEndDay";
//                         await sendNotification(action_name, item._id);
//                     } else {
//                         console.log("Subscriptions period is running.");
//                     }
//                 } else {
//                     return;
//                 }
//             }
//         }
//         return;
//     } catch (error) {
//         logger.error(`Error while fetching agencies: ${error}`);
//         return error?.message;
//     }
// };

module.exports = {
    sendNotification,
    readNotification,
    getNotification,
    cronJobNotification,
};
