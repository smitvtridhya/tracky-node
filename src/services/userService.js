const User = require("../models/userSchema");
const Role = require("../models/roleSchema");
const Track = require("../models/trackRecordSchema");
const logger = require("../logger");
const moment = require("moment");
const {
    returnMessage,
    validateEmail,
    invitationEmailTemplate,
    paginationObject,
    validateUserName,
} = require("../utils/utils");
const PaymentService = require("./paymentService");
const paymentService = new PaymentService();
const PastClient = require("../services/pastclientService");
const pastClient = new PastClient();
const TrackService = require("../services/trackRecordService");
const trackService = new TrackService();
const PaymentHistory = require("../models/paymentHistorySchema");
const ReferralHistory = require("../models/referralHistorySchema");
const FreeSubscriptionHistory = require("../models/freeSubscriptionHistorySchema");
const stripe = require("stripe")(process.env.STRIPE_SECRET_KEY);
const fs = require("fs");
const sendEmail = require("../helpers/sendEmail");
const { sendNotification } = require("./notificationService");

class UserService {
    updateProfile = async (payload, files, user) => {
        try {
            if (!payload.role) return returnMessage("roleUndefined");
            if (!payload.track_record) return returnMessage("trackRecordNotDefine");
            const {
                role,
                bio,
                average_deal_size,
                country,
                skills,
                language,
                time_zone,
                bound,
                last_name,
                first_name,
                user_name,
                user_settings,
            } = payload;

            let profileImageFileName, trackRecordCsvFileName;
            if (files["profile_image"]) {
                profileImageFileName = "uploads/" + files["profile_image"][0]?.filename;
            }

            if (user_name && !user?.user_name) {
                const username_exist = await User.findOne({
                    user_name: payload?.user_name,
                    _id: { $ne: user?._id },
                }).lean();
                if (username_exist) return returnMessage("usernameAlreadyExist");
                if (!validateUserName(user_name)) return returnMessage("invalidUsername");
            }

            await User.findByIdAndUpdate(
                user._id,
                {
                    role,
                    last_name,
                    first_name,
                    bio,
                    average_deal_size,
                    country,
                    skills,
                    language,
                    time_zone,
                    profile_image: profileImageFileName,
                    bound,
                    user_name,
                    user_settings,
                },
                { new: true }
            );

            if (
                files["track_record_csv"] &&
                fs.existsSync(files["track_record_csv"][0]?.path)
            ) {
                trackRecordCsvFileName =
                    "uploads/" + files["track_record_csv"][0]?.filename;
                const bufferString = fs.readFileSync(
                    files["track_record_csv"][0]?.path,
                    "utf-8"
                );
                const role = await Role.findById(payload?.role).lean();
                const data = [];
                let isFirstLine = true;

                bufferString.split("\n").forEach((line) => {
                    if (isFirstLine) {
                        isFirstLine = false;
                        return;
                    }

                    const columns = line.split(",");
                    if (columns.some((column) => column.trim() === "")) {
                        logger.info("Skipping row with empty column");
                        return;
                    }
                    const currentDate = moment().format("DD/MM/YYYY");
                    const csvDate = moment(columns[0], "DD/MM/YYYY");

                    if (csvDate.isAfter(currentDate)) {
                        logger.info("Skipping row with future date");
                        return;
                    }

                    if (role.key === "closer") {
                        data.push({
                            date: columns[0],
                            total_call: parseInt(columns[1]),
                            total_client: parseInt(columns[2]),
                            total_closed: parseInt(columns[3]),
                            total_lost: parseInt(columns[4]),
                            average_deal_size: payload.average_deal_size,
                            user_id: payload.user_id,
                        });
                    } else if (role.key === "appointment_setter") {
                        data.push({
                            date: columns[0],
                            total_chat: parseInt(columns[1]),
                            total_client: parseInt(columns[2]),
                            total_closed: parseInt(columns[3]),
                            total_lost: parseInt(columns[4]),
                            average_deal_size: payload.average_deal_size,
                            user_id: payload.user_id,
                        });
                    }
                });

                fs.unlinkSync(files["track_record_csv"][0]?.path);
                await Track.deleteMany({ user_id: user._id });
                await Track.insertMany(data);
            }
            if (user?.on_board) return { on_board_complete: true };
            const checkoutLink = await paymentService.checkoutSession(
                {
                    plan_id: payload?.plan_id,
                    success_url: payload?.success_url,
                    cancel_url: payload?.cancel_url,
                },
                user
            );
            if (typeof checkoutLink === "string") return checkoutLink;

            return checkoutLink;
        } catch (error) {
            logger.error("Error while update profile", error);
            return error.message;
        }
    };

    getProfilebyId = async (user) => {
        try {
            let profileData = await User.findById(user._id)
                .select("-password -last_session")
                .populate("role")
                .lean();
            if (!profileData) return returnMessage("profileNotExist");

            let trackData = await Track.find({ user_id: user._id }).lean();

            const sumData = {};

            if (profileData?.role?.key === "setter") {
                sumData.total_chat = trackData.reduce(
                    (sum, entry) => sum + entry.total_chat,
                    0
                );
            } else if (profileData?.role?.key === "closer") {
                sumData.total_calls = trackData.reduce(
                    (sum, entry) => sum + entry.total_calls,
                    0
                );
            }

            sumData.total_client = trackData.reduce(
                (sum, entry) => sum + entry.total_client,
                0
            );
            sumData.total_closed = trackData.reduce(
                (sum, entry) => sum + entry.total_closed,
                0
            );
            sumData.total_lost = trackData.reduce(
                (sum, entry) => sum + entry.total_lost,
                0
            );

            const totalDealSize = trackData.reduce(
                (sum, entry) => sum + entry.average_deal_size,
                0
            );
            sumData.average_deal_size =
                trackData.length > 0 ? totalDealSize / trackData.length : 0;

            if (!profileData) return returnMessage("profileNotExist");
            return { profileData, sumData };
        } catch (error) {
            logger.error("Error while fetch Profile", error);
            return error.message;
        }
    };

    editProfile = async (payload, files, user) => {
        try {
            const user_details = await User.findById(user?._id).lean();
            const {
                first_name,
                last_name,
                bio,
                role,
                language,
                skills,
                bound,
                time_zone,
                average_deal_size,
                user_settings,
            } = payload;

            const update_data = {
                first_name,
                last_name,
                bio,
                role,
                language,
                skills,
                bound,
                time_zone,
                average_deal_size,
                user_settings,
            };

            if (payload?.user_name && !user_details?.user_name) {
                const username_exist = await User.findOne({
                    user_name: payload?.user_name,
                    _id: { $ne: user?._id },
                }).lean();
                if (username_exist) return returnMessage("usernameAlreadyExist");
                if (!validateUserName(payload?.user_name))
                    return returnMessage("invalidUsername");
                update_data.user_name = payload?.user_name;
            }

            if (files?.fieldname === "profile_image") {
                update_data.profile_image = "uploads/" + files?.filename;
                if (fs.existsSync(`src/public/uploads/${user?.profile_image}`)) {
                    fs.unlinkSync(`src/public/uploads/${user?.profile_image}`);
                }
            }

            await User.findByIdAndUpdate(user._id, update_data, {
                new: true,
            });
            return;
        } catch (error) {
            logger.error("Error while updating profile", error);
            return error.message;
        }
    };

    deleteProfile = async (user) => {
        try {
            const user_exist = await User.findById(user._id).lean();
            if (!user_exist) return returnMessage("userIdNotExist");

            const promise_array = [
                User.findByIdAndUpdate(user_exist._id, {
                    email_verified: false,
                    on_board: false,
                    is_deleted: true,
                    plan_purchased: false,
                    plan_purchased_type: null,
                    authenticator_secret: {},
                }),
                PaymentHistory.updateMany({ user_id: user_exist._id }, { active: false }),
            ];

            if (user_exist?.subscription_id)
                promise_array.push(
                    stripe.subscriptions.cancel(user_exist?.subscription_id)
                );

            await Promise.all(promise_array);

            let action_name = "userDeletedSuccess";
            await sendNotification(action_name, user_exist._id);

            return true;
        } catch (error) {
            logger.error("Error while deleting the user", error);
            return error.message;
        }
    };

    sendInvitation = async (payload, user) => {
        try {
            const { email } = payload;
            if (!validateEmail(email)) return returnMessage("invalidEmail");
            const email_exist = await User.findOne({ email }).lean();
            if (email_exist) return returnMessage("emailExist");
            const link = `${process.env.REACT_APP_BASE_URL}/signup?referral=${user?.referral_code}`;
            const email_template = invitationEmailTemplate(
                link,
                user?.user_name ? user?.user_name : user?.first_name + user?.last_name
            );
            sendEmail(email, email_template, returnMessage("invitationEmailSubject"));

            await ReferralHistory.create({
                referral_code: user?.referral_code,
                referred_by: user?._id,
                email,
                registered: false,
            });
            return;
        } catch (error) {
            logger.error("Error while send an invitation", error);
            return error.message;
        }
    };

    shareProfile = async (params, query) => {
        try {
            if (!params._id) {
                return returnMessage("userNotFound");
            }
            const profileData = await trackService.getTrackRecord(params);
            const data = await trackService.getMonthlyData(query, params);

            return { data, profileData };
        } catch (error) {
            logger.error("Error while sharing Profile", error);
            return error.message;
        }
    };

    referralStatus = async (user) => {
        try {
            const [successful_signup, used_free_subscription] = await Promise.all([
                ReferralHistory.countDocuments({
                    referred_by: user?._id,
                    registered: true,
                    referral_code: user?.referral_code,
                }).lean(),
                FreeSubscriptionHistory.countDocuments({ user_id: user?._id }).lean(),
            ]);
            return {
                successful_signup,
                total_free_subscription: Math.floor(successful_signup / 10),
                used_free_subscription,
                available_free_subscription: Math.abs(
                    Math.floor(successful_signup / 10) - used_free_subscription
                ),
            };
        } catch (error) {
            logger.error(`Error while fetching referral status: ${error}`);
            return error.message;
        }
    };

    sharePastClient = async (searchObj, params) => {
        try {
            if (!params._id) {
                return returnMessage("userNotFound");
            }
            const pastClientShare = await pastClient.clientList(searchObj, params);
            return pastClientShare;
        } catch (error) {
            logger.error("Error while sharing Profile", error);
            return error.message;
        }
    };

    userList = async (searchObj) => {
        try {
            const pagination = paginationObject(searchObj);
            const queryObj = { is_deleted: false };

            if (searchObj.search && searchObj.search !== "") {
                queryObj["$or"] = [
                    {
                        user_name: {
                            $regex: searchObj.search.toLowerCase(),
                            $options: "i",
                        },
                    },
                    {
                        last_name: {
                            $regex: searchObj.search.toLowerCase(),
                            $options: "i",
                        },
                    },
                    {
                        first_name: {
                            $regex: searchObj.search.toLowerCase(),
                            $options: "i",
                        },
                    },
                    {
                        email: {
                            $regex: searchObj.search.toLowerCase(),
                            $options: "i",
                        },
                    },
                    {
                        status: {
                            $regex: searchObj.search.toLowerCase(),
                            $options: "i",
                        },
                    },
                    {
                        "role_Data.key": {
                            $regex: searchObj.search.toLowerCase(),
                            $options: "i",
                        },
                    },
                ];
            }

            const aggregationPipeline = [
                {
                    $lookup: {
                        from: "roles",
                        localField: "role",
                        foreignField: "_id",
                        as: "role_Data",
                        pipeline: [{ $project: { key: 1, label: 1 } }],
                    },
                },
                {
                    $unwind: { path: "$role_Data", preserveNullAndEmptyArrays: true },
                },
                {
                    $match: queryObj,
                },
                {
                    $project: {
                        key: 1,
                        label: 1,
                        role_Data: 1,
                        createdAt: 1,
                        updatedAt: 1,
                        first_name: 1,
                        last_name: 1,
                        user_name: 1,
                        email: 1,
                        country: 1,
                        status: 1,
                        is_deleted: 1,
                        role_Data_key: "$role_Data.key",
                    },
                },
            ];

            const userList = await User.aggregate(aggregationPipeline)
                .sort(pagination.sort)
                .skip(pagination.skip)
                .limit(pagination.resultPerPage);

            const userData = await User.aggregate(aggregationPipeline);

            userList.forEach((user) => {
                if (!user.user_name && user.first_name && user.last_name) {
                    user.user_name = `${user.first_name}${user.last_name}`;
                }
            });
            return {
                userList,
                pageCount: Math.ceil(userData.length / pagination.resultPerPage) || 0,
            };
        } catch (error) {
            logger.error("Error while fetch user list ", error);
            return error.message;
        }
    };

    getUserById = async (payload, id) => {
        try {
            let profileData = await User.findById(id)
                .select("-password -last_session")
                .populate("role")
                .lean();
            if (!profileData) return returnMessage("profileNotExist");

            let trackData = await Track.find({ user_id: id }).lean();
            const sumData = {};

            if (profileData?.role?.key === "setter") {
                sumData.total_chat = trackData.reduce(
                    (sum, entry) => sum + entry.total_chat,
                    0
                );
            } else if (profileData?.role?.key === "closer") {
                sumData.total_calls = trackData.reduce(
                    (sum, entry) => sum + entry.total_calls,
                    0
                );
            }

            sumData.total_client = trackData.reduce(
                (sum, entry) => sum + entry.total_client,
                0
            );
            sumData.total_closed = trackData.reduce(
                (sum, entry) => sum + entry.total_closed,
                0
            );
            sumData.total_lost = trackData.reduce(
                (sum, entry) => sum + entry.total_lost,
                0
            );

            const totalDealSize = trackData.reduce(
                (sum, entry) => sum + entry.average_deal_size,
                0
            );
            sumData.average_deal_size =
                trackData.length > 0 ? totalDealSize / trackData.length : 0;

            return { profileData, sumData };
        } catch (error) {
            logger.error("Error while fetching user ", error);
            return error.message;
        }
    };

    updateUserStatus = async (payload, id) => {
        try {
            return await User.findByIdAndUpdate(id, payload, { new: true });
        } catch (error) {
            logger.error("Error while updating status", error);
            return error.message;
        }
    };

    deleteUser = async (id) => {
        try {
            const user_exist = await User.findById(id).lean();
            if (!user_exist) return returnMessage("userIdNotExist");

            const promise_array = [
                User.findByIdAndUpdate(user_exist._id, {
                    email_verified: false,
                    on_board: false,
                    is_deleted: true,
                    plan_purchased: false,
                    plan_purchased_type: null,
                    authenticator_secret: {},
                }),
                PaymentHistory.updateMany({ user_id: user_exist._id }, { active: false }),
            ];

            if (user_exist?.subscription_id)
                promise_array.push(
                    stripe.subscriptions.cancel(user_exist?.subscription_id)
                );

            await Promise.all(promise_array);
            return true;
        } catch (error) {
            logger.error("Error while deleting the user", error);
            return error.message;
        }
    };
}

module.exports = UserService;
