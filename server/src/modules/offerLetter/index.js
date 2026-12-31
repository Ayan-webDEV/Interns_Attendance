import offerLetterModule from "./offerLetter.router.cjs";

export const offerLetterRouter = offerLetterModule.router;
export const connectOfferMongoDB = offerLetterModule.connectOfferMongoDB;
export const closeOfferMongoDB = offerLetterModule.closeOfferMongoDB;
export const getSentOfferByInternId = offerLetterModule.getSentOfferByInternId;
export const getSentOfferByEmail = offerLetterModule.getSentOfferByEmail;
export const getSentOffersByEmails = offerLetterModule.getSentOffersByEmails;
export const getLatestSentOffersByEmails = offerLetterModule.getLatestSentOffersByEmails;
export const setOfferSentHook = offerLetterModule.setOfferSentHook;
