const { createPgModel } = require('../db/pgModel');
const { agreements } = require('../db/schema');

module.exports = createPgModel('Agreement', agreements, {
  populateMap: {
    candidate: 'RecruitmentManagement',
    employee: 'User',
    createdBy: 'User',
    updatedBy: 'User',
  },
  defaults: {
    recipientType: 'candidate',
    officeLocation: 'Ahmedabad',
    companyName: 'Vahlay Consulting Inc.',
    templateContent: '',
    documentContent: '',
    fields: {},
    uploadedDocuments: [],
    questionAnswers: {},
    status: 'pending',
    packOrder: 0,
    candidateHasSigned: false,
    candidateSignatureImage: '',
    managerSignatureImage: '',
    managerName: 'Harshad Prajapati (HR/Manger)',
    emailDelivery: { sent: false },
    signedConfirmationDelivery: { sentToRecipient: false, sentToAdmin: false },
  },
});
