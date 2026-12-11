const env = require('../config/env');
const { sendSystemEmail } = require('./mailService');
const logger = require('../utils/logger');

const escapeHtml = (value) =>
  String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');

/**
 * Builds standard header for Vahlay Consulting branded emails
 */
const getBrandEmailHeader = (headline, badgeText = 'Official Notification') => `
  <tr>
    <td style="background-color: #0f172a; padding: 28px 32px; text-align: center; border-radius: 12px 12px 0 0;">
      <div style="display: inline-block; padding: 4px 12px; background: rgba(220, 38, 38, 0.2); border: 1px solid #dc2626; border-radius: 20px; color: #f87171; font-size: 11px; font-weight: 700; text-transform: uppercase; letter-spacing: 1.5px; margin-bottom: 12px;">
        ${badgeText}
      </div>
      <h1 style="color: #ffffff; font-size: 22px; font-weight: 800; letter-spacing: 0.5px; margin: 0 0 4px 0; text-transform: uppercase;">
        VAHLAY CONSULTING INC.
      </h1>
      <p style="color: #94a3b8; font-size: 12px; margin: 0; font-weight: 500; letter-spacing: 0.5px;">
        ${headline || 'Human Resources & Corporate Governance'}
      </p>
    </td>
  </tr>
`;

/**
 * Builds standard footer for Vahlay Consulting emails
 */
const getBrandEmailFooter = () => `
  <tr>
    <td style="background-color: #f8fafc; padding: 24px 32px; border-top: 1px solid #e2e8f0; border-radius: 0 0 12px 12px; text-align: center;">
      <p style="color: #64748b; font-size: 11px; margin: 0 0 6px 0; line-height: 1.5;">
        <strong>Vahlay Consulting Inc.</strong> · Human Resources & Compliance Directorate
      </p>
      <p style="color: #94a3b8; font-size: 10px; margin: 0; line-height: 1.4;">
        This automated notification is transmitted in confidence for the named recipient only.<br/>
        If you received this in error, please contact HR immediately at compliance@vahlayconsulting.com.
      </p>
    </td>
  </tr>
`;

/**
 * SEND WAY: Dispatches an official agreement notification to candidate/employee via SMTP
 */
const sendAgreementDispatchEmail = async ({ agreement, signingUrl }) => {
  const recipientEmail = String(agreement?.candidateEmail || '').trim().toLowerCase();
  if (!recipientEmail || !recipientEmail.includes('@')) {
    logger.warn('Skipping agreement dispatch email: no valid recipient email provided', {
      agreementId: agreement?._id,
      recipientEmail,
    });
    return { ok: false, error: 'Recipient email is missing or invalid' };
  }

  const candidateName = agreement.candidateName || 'Valued Colleague';
  const docTitle = agreement.documentTitle || agreement.templateName || 'Official Employment Agreement';
  const jobTitle = agreement.jobTitle || 'Associate';
  const department = agreement.department || 'Operations';
  const officeLocation = agreement.officeLocation || 'Ahmedabad';
  const targetUrl = signingUrl || `${env.appBaseUrl}/candidate-agreement/${agreement._id}`;

  const subject = `Action Required: Please Review & Sign Your ${docTitle} — Vahlay Consulting`;

  const html = `
<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>${subject}</title>
</head>
<body style="margin: 0; padding: 0; background-color: #f1f5f9; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; -webkit-font-smoothing: antialiased;">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background-color: #f1f5f9; padding: 32px 16px;">
    <tr>
      <td align="center">
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width: 600px; background-color: #ffffff; border-radius: 12px; border: 1px solid #e2e8f0; box-shadow: 0 4px 6px -1px rgba(0, 0, 0, 0.05);">
          ${getBrandEmailHeader('Official Document Execution Portal', 'Signature Required')}
          
          <tr>
            <td style="padding: 32px 32px 24px 32px;">
              <h2 style="color: #0f172a; font-size: 18px; font-weight: 700; margin: 0 0 16px 0;">
                Dear ${candidateName},
              </h2>
              
              <p style="color: #334155; font-size: 14px; line-height: 1.6; margin: 0 0 20px 0;">
                Human Resources has issued your official <strong>${docTitle}</strong> for review and digital signature.
                Please examine the terms, policies, and compensation details through our secure digital signing portal.
              </p>

              <!-- Document Parameters Summary Box -->
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background-color: #f8fafc; border: 1px solid #e2e8f0; border-radius: 8px; margin: 0 0 24px 0;">
                <tr>
                  <td style="padding: 16px 20px;">
                    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="font-size: 13px;">
                      <tr>
                        <td style="padding: 6px 0; color: #64748b; width: 140px; font-weight: 500;">Document:</td>
                        <td style="padding: 6px 0; color: #0f172a; font-weight: 700;">${docTitle}</td>
                      </tr>
                      <tr>
                        <td style="padding: 6px 0; color: #64748b; font-weight: 500;">Recipient:</td>
                        <td style="padding: 6px 0; color: #0f172a; font-weight: 600;">${candidateName} (${recipientEmail})</td>
                      </tr>
                      <tr>
                        <td style="padding: 6px 0; color: #64748b; font-weight: 500;">Role / Post:</td>
                        <td style="padding: 6px 0; color: #0f172a; font-weight: 600;">${jobTitle}</td>
                      </tr>
                      <tr>
                        <td style="padding: 6px 0; color: #64748b; font-weight: 500;">Department:</td>
                        <td style="padding: 6px 0; color: #0f172a; font-weight: 600;">${department}</td>
                      </tr>
                      <tr>
                        <td style="padding: 6px 0; color: #64748b; font-weight: 500;">Branch Office:</td>
                        <td style="padding: 6px 0; color: #0f172a; font-weight: 600;">${officeLocation} Office</td>
                      </tr>
                    </table>
                  </td>
                </tr>
              </table>

              <!-- Action Call to Action Button -->
              <div style="text-align: center; margin: 28px 0 12px 0;">
                <a href="${targetUrl}" target="_blank" style="display: inline-block; background-color: #2563eb; color: #ffffff; font-size: 14px; font-weight: 700; text-decoration: none; padding: 14px 32px; border-radius: 8px; box-shadow: 0 2px 4px rgba(37, 99, 235, 0.3);">
                  Review &amp; Digitally Sign Document
                </a>
              </div>
            </td>
          </tr>

          ${getBrandEmailFooter()}
        </table>
      </td>
    </tr>
  </table>
</body>
</html>
`;

  const text = `
VAHLAY CONSULTING INC. — OFFICIAL CANDIDATE NOTIFICATION
Action Required: Please Review & Sign Your ${docTitle}

Dear ${candidateName},

Human Resources has issued your official ${docTitle} for review and digital signature.

DOCUMENT DETAILS:
- Document: ${docTitle}
- Recipient: ${candidateName} (${recipientEmail})
- Role: ${jobTitle}
- Department: ${department}
- Office: ${officeLocation} Office

Please click the secure link below to review and complete your digital signature:
${targetUrl}

Vahlay Consulting Inc. · Human Resources & Corporate Governance
`;

  try {
    const result = await sendSystemEmail({
      to: recipientEmail,
      routeKey: 'agreements',
      subject,
      text,
      html,
    });
    logger.info(`Agreement dispatch email sent via SMTP to ${recipientEmail}`, {
      messageId: result.messageId,
      agreementId: agreement._id,
    });
    return { ok: true, messageId: result.messageId };
  } catch (err) {
    logger.error(`Failed to send agreement dispatch email to ${recipientEmail}`, {
      error: err.message,
      agreementId: agreement._id,
    });
    return { ok: false, error: err.message || 'SMTP delivery failed' };
  }
};

/**
 * RECEIVE WAY (Part 1): Sends execution confirmation copy to the recipient
 */
const sendAgreementSignedConfirmationToRecipient = async ({ agreement }) => {
  const recipientEmail = String(agreement?.candidateEmail || '').trim().toLowerCase();
  if (!recipientEmail || !recipientEmail.includes('@')) return { ok: false };

  const candidateName = agreement.candidateName || 'Valued Colleague';
  const docTitle = agreement.documentTitle || agreement.templateName || 'Official Employment Agreement';
  const targetUrl = `${env.appBaseUrl}/candidate-agreement/${agreement._id}`;
  const signedDateStr = new Date(agreement.signedAt || Date.now()).toLocaleString('en-US', {
    dateStyle: 'medium',
    timeStyle: 'short',
  });

  const subject = `Executed Copy: Your ${docTitle} has been Digitally Signed — Vahlay Consulting`;

  const html = `
<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <title>${subject}</title>
</head>
<body style="margin: 0; padding: 0; background-color: #f1f5f9; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif;">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background-color: #f1f5f9; padding: 32px 16px;">
    <tr>
      <td align="center">
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width: 600px; background-color: #ffffff; border-radius: 12px; border: 1px solid #e2e8f0; box-shadow: 0 4px 6px -1px rgba(0, 0, 0, 0.05);">
          ${getBrandEmailHeader('Executed Document Confirmation', 'Verified & Signed ✓')}
          
          <tr>
            <td style="padding: 32px;">
              <div style="text-align: center; margin-bottom: 24px;">
                <div style="display: inline-block; width: 48px; height: 48px; line-height: 48px; border-radius: 50%; background-color: #dcfce7; color: #16a34a; font-size: 24px; font-weight: bold;">
                  ✓
                </div>
                <h2 style="color: #0f172a; font-size: 18px; font-weight: 700; margin: 12px 0 4px 0;">
                  Agreement Successfully Executed!
                </h2>
                <p style="color: #16a34a; font-size: 13px; font-weight: 600; margin: 0;">
                  Your digital signature has been verified and permanently bound.
                </p>
              </div>

              <p style="color: #334155; font-size: 14px; line-height: 1.6; margin: 0 0 20px 0;">
                Dear ${candidateName},<br/><br/>
                Thank you for completing the signing process for your <strong>${docTitle}</strong>.
                An executed copy has been logged with Vahlay Consulting Human Resources and safely archived in the corporate vault.
              </p>

              <!-- Audit Summary -->
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background-color: #f8fafc; border: 1px solid #e2e8f0; border-radius: 8px; margin: 0 0 24px 0; font-size: 13px;">
                <tr>
                  <td style="padding: 16px 20px;">
                    <table role="presentation" width="100%" cellpadding="0" cellspacing="0">
                      <tr>
                        <td style="padding: 5px 0; color: #64748b; width: 140px;">Document:</td>
                        <td style="padding: 5px 0; color: #0f172a; font-weight: 700;">${docTitle}</td>
                      </tr>
                      <tr>
                        <td style="padding: 5px 0; color: #64748b;">Signer Name:</td>
                        <td style="padding: 5px 0; color: #0f172a; font-weight: 600;">${candidateName}</td>
                      </tr>
                      <tr>
                        <td style="padding: 5px 0; color: #64748b;">Signed Timestamp:</td>
                        <td style="padding: 5px 0; color: #0f172a; font-weight: 600;">${signedDateStr}</td>
                      </tr>
                    </table>
                  </td>
                </tr>
              </table>

              <div style="text-align: center; margin: 24px 0;">
                <a href="${targetUrl}" target="_blank" style="display: inline-block; background-color: #0f172a; color: #ffffff; font-size: 13px; font-weight: 700; text-decoration: none; padding: 12px 28px; border-radius: 8px;">
                  View Executed Document Online
                </a>
              </div>
            </td>
          </tr>

          ${getBrandEmailFooter()}
        </table>
      </td>
    </tr>
  </table>
</body>
</html>
`;

  try {
    const result = await sendSystemEmail({
      to: recipientEmail,
      routeKey: 'agreements',
      subject,
      text: `Dear ${candidateName},\n\nYour ${docTitle} has been successfully executed on ${signedDateStr}.\nView executed document: ${targetUrl}`,
      html,
    });
    return { ok: true, messageId: result.messageId };
  } catch (err) {
    logger.warn(`Could not deliver signed confirmation to recipient ${recipientEmail}: ${err.message}`);
    return { ok: false, error: err.message };
  }
};

/**
 * RECEIVE WAY (Part 2): Sends execution alert email to HR / Admin mailbox
 */
const sendAgreementSignedAlertToHR = async ({ agreement }) => {
  const adminEmail = process.env.SMTP_FROM_EMAIL || process.env.SMTP_USER || 'jeet.vahlay@gmail.com';
  const candidateName = agreement.candidateName || 'Candidate';
  const docTitle = agreement.documentTitle || agreement.templateName || 'Agreement';
  const office = agreement.officeLocation || 'Ahmedabad';
  const signedDateStr = new Date(agreement.signedAt || Date.now()).toLocaleString('en-US');
  const erpVaultUrl = `${env.appBaseUrl}/manage-interviews?section=agreements&tab=vault`;

  const subject = `[Agreement Executed] ${candidateName} has Signed ${docTitle} (${office} Office)`;

  const html = `
<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <title>${subject}</title>
</head>
<body style="margin: 0; padding: 0; background-color: #f1f5f9; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif;">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background-color: #f1f5f9; padding: 32px 16px;">
    <tr>
      <td align="center">
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width: 600px; background-color: #ffffff; border-radius: 12px; border: 1px solid #e2e8f0; box-shadow: 0 4px 6px -1px rgba(0, 0, 0, 0.05);">
          ${getBrandEmailHeader('TeamHub ERP Administration Alert', 'Agreement Executed')}
          
          <tr>
            <td style="padding: 32px;">
              <h2 style="color: #0f172a; font-size: 17px; font-weight: 700; margin: 0 0 16px 0;">
                Candidate Digital Agreement Signed
              </h2>
              
              <p style="color: #334155; font-size: 14px; line-height: 1.6; margin: 0 0 20px 0;">
                The recipient <strong>${candidateName}</strong> has completed the online review and signed their <strong>${docTitle}</strong>.
              </p>

              <!-- Audit Details -->
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background-color: #f8fafc; border: 1px solid #e2e8f0; border-radius: 8px; margin: 0 0 24px 0; font-size: 13px;">
                <tr>
                  <td style="padding: 16px 20px;">
                    <table role="presentation" width="100%" cellpadding="0" cellspacing="0">
                      <tr>
                        <td style="padding: 5px 0; color: #64748b; width: 140px;">Signer:</td>
                        <td style="padding: 5px 0; color: #0f172a; font-weight: 700;">${candidateName}</td>
                      </tr>
                      <tr>
                        <td style="padding: 5px 0; color: #64748b;">Email Address:</td>
                        <td style="padding: 5px 0; color: #0f172a;">${agreement.candidateEmail || 'N/A'}</td>
                      </tr>
                      <tr>
                        <td style="padding: 5px 0; color: #64748b;">Role &amp; Branch:</td>
                        <td style="padding: 5px 0; color: #0f172a; font-weight: 600;">${agreement.jobTitle || 'Associate'} · ${office} Office</td>
                      </tr>
                      <tr>
                        <td style="padding: 5px 0; color: #64748b;">Document:</td>
                        <td style="padding: 5px 0; color: #2563eb; font-weight: 700;">${docTitle} (${agreement.templateId})</td>
                      </tr>
                      <tr>
                        <td style="padding: 5px 0; color: #64748b;">Signed At:</td>
                        <td style="padding: 5px 0; color: #0f172a;">${signedDateStr}</td>
                      </tr>
                    </table>
                  </td>
                </tr>
              </table>

              <div style="text-align: center; margin: 24px 0;">
                <a href="${erpVaultUrl}" target="_blank" style="display: inline-block; background-color: #2563eb; color: #ffffff; font-size: 13px; font-weight: 700; text-decoration: none; padding: 12px 28px; border-radius: 8px;">
                  Open Signed Vault in TeamHub ERP
                </a>
              </div>
            </td>
          </tr>

          ${getBrandEmailFooter()}
        </table>
      </td>
    </tr>
  </table>
</body>
</html>
`;

  try {
    const result = await sendSystemEmail({
      to: adminEmail,
      routeKey: 'agreements',
      subject,
      text: `[Agreement Executed]\n\nRecipient: ${candidateName} (${agreement.candidateEmail})\nDocument: ${docTitle}\nBranch: ${office}\nSigned At: ${signedDateStr}\n\nReview in TeamHub ERP: ${erpVaultUrl}`,
      html,
    });
    return { ok: true, messageId: result.messageId };
  } catch (err) {
    logger.warn(`Could not deliver signed alert to HR mailbox ${adminEmail}: ${err.message}`);
    return { ok: false, error: err.message };
  }
};

/**
 * SEND WAY: Dispatches an official pre-joining information form notification to candidate via SMTP
 */
const sendPreJoiningDispatchEmail = async ({ candidate, formUrl }) => {
  const recipientEmail = String(candidate?.email || '').trim().toLowerCase();
  if (!recipientEmail || !recipientEmail.includes('@')) {
    logger.warn('Skipping pre-joining email: no valid recipient email provided', {
      candidateId: candidate?._id,
      recipientEmail,
    });
    return { ok: false, error: 'Recipient email is missing or invalid' };
  }

  const candidateName = candidate.candidateName || 'Valued Candidate';
  const jobTitle = candidate.candidatePost || candidate.positionAppliedFor || 'Selected Associate';
  const department = candidate.department || 'Operations';
  const officeLocation = candidate.branch || 'Ahmedabad';
  const targetUrl = formUrl || `${env.appBaseUrl}/pre-joining/${candidate._id}`;

  const subject = `Action Required: Candidate Pre-Joining Information Form — Vahlay Consulting Inc.`;

  const html = `
<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>${subject}</title>
</head>
<body style="margin: 0; padding: 0; background-color: #f1f5f9; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; -webkit-font-smoothing: antialiased;">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background-color: #f1f5f9; padding: 32px 16px;">
    <tr>
      <td align="center">
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width: 600px; background-color: #ffffff; border-radius: 12px; border: 1px solid #e2e8f0; box-shadow: 0 4px 6px -1px rgba(0, 0, 0, 0.05);">
          ${getBrandEmailHeader('Candidate Onboarding & Dossier Setup', 'Pre-Joining Verification')}
          
          <tr>
            <td style="padding: 32px 32px 24px 32px;">
              <h2 style="color: #0f172a; font-size: 18px; font-weight: 700; margin: 0 0 16px 0;">
                Dear ${candidateName},
              </h2>
              
              <p style="color: #334155; font-size: 14px; line-height: 1.6; margin: 0 0 16px 0;">
                Congratulations on your selection with <strong>Vahlay Consulting Inc.</strong>
              </p>

              <p style="color: #334155; font-size: 14px; line-height: 1.6; margin: 0 0 20px 0;">
                Before we can issue your official employment agreements, policies, and appointment documentation, please complete our secure digital <strong>Pre-Joining Information Form</strong>. This enables our HR Directorate to verify your personal details, emergency contacts, statutory numbers, and bank account parameters for payroll configuration.
              </p>

              <!-- Candidate Parameters Summary Box -->
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background-color: #f8fafc; border: 1px solid #e2e8f0; border-radius: 8px; margin: 0 0 24px 0;">
                <tr>
                  <td style="padding: 16px 20px;">
                    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="font-size: 13px;">
                      <tr>
                        <td style="padding: 6px 0; color: #64748b; width: 140px; font-weight: 500;">Candidate:</td>
                        <td style="padding: 6px 0; color: #0f172a; font-weight: 700;">${candidateName}</td>
                      </tr>
                      <tr>
                        <td style="padding: 6px 0; color: #64748b; font-weight: 500;">Email:</td>
                        <td style="padding: 6px 0; color: #0f172a; font-weight: 600;">${recipientEmail}</td>
                      </tr>
                      <tr>
                        <td style="padding: 6px 0; color: #64748b; font-weight: 500;">Designation / Post:</td>
                        <td style="padding: 6px 0; color: #0f172a; font-weight: 600;">${jobTitle}</td>
                      </tr>
                      <tr>
                        <td style="padding: 6px 0; color: #64748b; font-weight: 500;">Department:</td>
                        <td style="padding: 6px 0; color: #0f172a; font-weight: 600;">${department}</td>
                      </tr>
                      <tr>
                        <td style="padding: 6px 0; color: #64748b; font-weight: 500;">Branch Office:</td>
                        <td style="padding: 6px 0; color: #0f172a; font-weight: 600;">${officeLocation} Office</td>
                      </tr>
                    </table>
                  </td>
                </tr>
              </table>

              <!-- Action Call to Action Button -->
              <div style="text-align: center; margin: 28px 0 12px 0;">
                <a href="${targetUrl}" target="_blank" style="display: inline-block; background-color: #2563eb; color: #ffffff; font-size: 14px; font-weight: 700; text-decoration: none; padding: 14px 32px; border-radius: 8px; box-shadow: 0 2px 4px rgba(37, 99, 235, 0.3);">
                  Complete Pre-Joining Form
                </a>
              </div>
            </td>
          </tr>

          ${getBrandEmailFooter()}
        </table>
      </td>
    </tr>
  </table>
</body>
</html>
`;

  const text = `
VAHLAY CONSULTING INC. — CANDIDATE PRE-JOINING NOTIFICATION
Action Required: Candidate Pre-Joining Information Form

Dear ${candidateName},

Congratulations on your selection with Vahlay Consulting Inc.

Before we can issue your official employment agreements, please complete our secure digital Pre-Joining Information Form:
${targetUrl}

CANDIDATE DETAILS:
- Candidate: ${candidateName} (${recipientEmail})
- Role: ${jobTitle}
- Department: ${department}
- Office: ${officeLocation} Office

Vahlay Consulting Inc. · Human Resources & Corporate Governance
`;

  try {
    const result = await sendSystemEmail({
      to: recipientEmail,
      routeKey: 'agreements',
      subject,
      text,
      html,
    });
    logger.info(`Pre-joining dispatch email sent via SMTP to ${recipientEmail}`, {
      candidateId: candidate._id,
      messageId: result?.messageId,
    });
    return { ok: true, messageId: result?.messageId };
  } catch (err) {
    logger.error(`Failed to send pre-joining email via SMTP to ${recipientEmail}`, {
      candidateId: candidate._id,
      error: err.message,
    });
    return { ok: false, error: err.message };
  }
};

/**
 * SEND WAY: Dispatches an automatic onboarding welcome & confirmation email when a candidate submits their pre-joining dossier
 */
const sendPreJoiningWelcomeEmail = async ({ candidate, formUrl }) => {
  const recipientEmail = String(candidate?.email || '').trim().toLowerCase();
  if (!recipientEmail || !recipientEmail.includes('@')) {
    logger.warn('Skipping pre-joining welcome email: no valid recipient email provided', {
      candidateId: candidate?._id,
      recipientEmail,
    });
    return { ok: false, error: 'Recipient email is missing or invalid' };
  }

  const candidateName = String(candidate?.candidateName || 'Valued Candidate').trim();
  const jobTitle = String(
    candidate?.candidatePost ||
      candidate?.positionAppliedFor ||
      candidate?.preJoiningData?.positionApplyingFor ||
      'Associate'
  ).trim();
  const rawPreferredJoining =
    candidate?.preJoiningData?.preferredJoiningDate || candidate?.joiningDateProvided || '';
  const preferredJoining = rawPreferredJoining
    ? String(rawPreferredJoining).slice(0, 10)
    : 'To Be Confirmed';
  const rawSubmittedAt = candidate?.preJoiningCompletedAt || candidate?.preJoiningData?.submittedAt || new Date();
  const submissionDate = new Date(rawSubmittedAt).toISOString().slice(0, 10);
  const targetUrl = formUrl || `${env.appBaseUrl}/pre-joining/${candidate._id}`;

  const safeName = escapeHtml(candidateName);
  const safeEmail = escapeHtml(recipientEmail);
  const safePosition = escapeHtml(jobTitle);
  const safePreferredJoining = escapeHtml(preferredJoining);
  const safeSubmissionDate = escapeHtml(submissionDate);
  const safeTargetUrl = escapeHtml(targetUrl);

  const subject = `Welcome to Vahlay Consulting Inc. — Onboarding Formalities Received (${candidateName})`;

  const html = `
<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>${escapeHtml(subject)}</title>
</head>
<body style="margin: 0; padding: 0; background-color: #f1f5f9; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; -webkit-font-smoothing: antialiased;">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background-color: #f1f5f9; padding: 28px 16px;">
    <tr>
      <td align="center">
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width: 600px; background-color: #ffffff; border-radius: 14px; border: 1px solid #e2e8f0; box-shadow: 0 6px 18px rgba(15, 23, 42, 0.06); overflow: hidden;">
          <!-- Crimson Header -->
          <tr>
            <td style="background: linear-gradient(135deg, #991b1b 0%, #b91c1c 100%); background-color: #991b1b; padding: 28px 32px; text-align: center;">
              <div style="display: inline-block; padding: 5px 14px; background-color: rgba(255, 255, 255, 0.14); border: 1px solid rgba(255, 255, 255, 0.35); border-radius: 999px; color: #ffffff; font-size: 10px; font-weight: 700; text-transform: uppercase; letter-spacing: 1.4px; margin-bottom: 12px;">
                OFFICIAL ONBOARDING CONFIRMATION
              </div>
              <h1 style="color: #ffffff; font-size: 22px; font-weight: 800; margin: 0 0 6px 0; letter-spacing: 0.2px;">
                Vahlay Consulting Inc.
              </h1>
              <p style="color: #fecaca; font-size: 12px; margin: 0; font-weight: 500;">
                Global Consulting &amp; Technology Solutions
              </p>
            </td>
          </tr>

          <!-- Main Body -->
          <tr>
            <td style="padding: 30px 32px 24px 32px;">
              <h2 style="color: #0f172a; font-size: 18px; font-weight: 700; margin: 0 0 14px 0;">
                Dear ${safeName},
              </h2>

              <p style="color: #334155; font-size: 14px; line-height: 1.65; margin: 0 0 14px 0;">
                We are thrilled to welcome you to the <strong>Vahlay Consulting</strong> family! Thank you for taking the time to complete your candidate onboarding and registration process.
              </p>

              <p style="color: #334155; font-size: 14px; line-height: 1.65; margin: 0 0 22px 0;">
                This email confirms that your <strong>joining formalities, profile registration, and documents have been received successfully</strong> by our Human Resources department.
              </p>

              <!-- Application Overview Box -->
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background-color: #fff5f5; border: 1px solid #fecaca; border-radius: 10px; margin: 0 0 24px 0;">
                <tr>
                  <td style="padding: 18px 20px;">
                    <div style="color: #991b1b; font-size: 11px; font-weight: 800; text-transform: uppercase; letter-spacing: 1px; margin-bottom: 12px;">
                      APPLICATION OVERVIEW
                    </div>
                    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="font-size: 13px;">
                      <tr>
                        <td style="padding: 5px 0; color: #64748b; width: 155px; font-weight: 500;">Candidate Name:</td>
                        <td style="padding: 5px 0; color: #0f172a; font-weight: 700;">${safeName}</td>
                      </tr>
                      <tr>
                        <td style="padding: 5px 0; color: #64748b; font-weight: 500;">Registered Email:</td>
                        <td style="padding: 5px 0; color: #0f172a; font-weight: 600;">${safeEmail}</td>
                      </tr>
                      <tr>
                        <td style="padding: 5px 0; color: #64748b; font-weight: 500;">Position Applied:</td>
                        <td style="padding: 5px 0; color: #b91c1c; font-weight: 700;">${safePosition}</td>
                      </tr>
                      <tr>
                        <td style="padding: 5px 0; color: #64748b; font-weight: 500;">Preferred Joining:</td>
                        <td style="padding: 5px 0; color: #0f172a; font-weight: 600;">${safePreferredJoining}</td>
                      </tr>
                      <tr>
                        <td style="padding: 5px 0; color: #64748b; font-weight: 500;">Submission Date:</td>
                        <td style="padding: 5px 0; color: #0f172a; font-weight: 600;">${safeSubmissionDate}</td>
                      </tr>
                      <tr>
                        <td style="padding: 6px 0 2px 0; color: #64748b; font-weight: 500;">Submission Status:</td>
                        <td style="padding: 6px 0 2px 0;">
                          <span style="display: inline-block; padding: 3px 10px; background-color: #dcfce7; color: #166534; border: 1px solid #bbf7d0; border-radius: 999px; font-size: 11px; font-weight: 700;">
                            &#10003; Formalities Received &amp; Logged
                          </span>
                        </td>
                      </tr>
                    </table>
                  </td>
                </tr>
              </table>

              <!-- What Happens Next -->
              <div style="color: #0f172a; font-size: 12px; font-weight: 800; text-transform: uppercase; letter-spacing: 0.8px; margin: 0 0 14px 0;">
                WHAT HAPPENS NEXT?
              </div>

              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin: 0 0 20px 0;">
                <tr>
                  <td valign="top" style="width: 30px; padding-bottom: 14px;">
                    <div style="width: 22px; height: 22px; border-radius: 50%; background-color: #991b1b; color: #ffffff; font-size: 11px; font-weight: 700; text-align: center; line-height: 22px;">1</div>
                  </td>
                  <td valign="top" style="padding-bottom: 14px;">
                    <div style="color: #0f172a; font-size: 13px; font-weight: 700; margin-bottom: 2px;">Document Verification</div>
                    <div style="color: #475569; font-size: 12px; line-height: 1.5;">Our compliance and onboarding team will review your submitted credentials and verification details.</div>
                  </td>
                </tr>
                <tr>
                  <td valign="top" style="width: 30px; padding-bottom: 14px;">
                    <div style="width: 22px; height: 22px; border-radius: 50%; background-color: #991b1b; color: #ffffff; font-size: 11px; font-weight: 700; text-align: center; line-height: 22px;">2</div>
                  </td>
                  <td valign="top" style="padding-bottom: 14px;">
                    <div style="color: #0f172a; font-size: 13px; font-weight: 700; margin-bottom: 2px;">HR Introduction &amp; Briefing</div>
                    <div style="color: #475569; font-size: 12px; line-height: 1.5;">A representative from our HR team will reach out directly with your schedule, orientation guidelines, and next steps.</div>
                  </td>
                </tr>
                <tr>
                  <td valign="top" style="width: 30px;">
                    <div style="width: 22px; height: 22px; border-radius: 50%; background-color: #991b1b; color: #ffffff; font-size: 11px; font-weight: 700; text-align: center; line-height: 22px;">3</div>
                  </td>
                  <td valign="top">
                    <div style="color: #0f172a; font-size: 13px; font-weight: 700; margin-bottom: 2px;">Training &amp; Program Onboarding</div>
                    <div style="color: #475569; font-size: 12px; line-height: 1.5;">You will receive all instructions regarding your 8-day structured training and performance evaluation program.</div>
                  </td>
                </tr>
              </table>

              <!-- Policy Reminder Box -->
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background-color: #fffbeb; border: 1px solid #fde68a; border-left: 4px solid #d97706; border-radius: 8px; margin: 0 0 24px 0;">
                <tr>
                  <td style="padding: 14px 16px;">
                    <div style="color: #92400e; font-size: 11px; font-weight: 800; text-transform: uppercase; letter-spacing: 0.6px; margin-bottom: 4px;">
                      IMPORTANT COMPANY POLICY REMINDER
                    </div>
                    <p style="color: #78350f; font-size: 12px; line-height: 1.55; margin: 0;">
                      Total Shift Duration is 9.5 hours (8.5 working hours with 1 hour break). In accordance with company policy, personal mobile phones are strictly restricted during active work hours on office premises.
                    </p>
                  </td>
                </tr>
              </table>

              <!-- CTA Button -->
              <div style="text-align: center; margin: 24px 0 8px 0;">
                <a href="${safeTargetUrl}" target="_blank" style="display: inline-block; background-color: #991b1b; color: #ffffff; font-size: 13px; font-weight: 700; text-decoration: none; padding: 13px 26px; border-radius: 8px; box-shadow: 0 2px 6px rgba(153, 27, 27, 0.25);">
                  View Your Candidate Profile &amp; Onboarding Dossier
                </a>
              </div>
            </td>
          </tr>

          <!-- Support Footer -->
          <tr>
            <td style="background-color: #f8fafc; padding: 20px 32px; border-top: 1px solid #e2e8f0;">
              <div style="color: #0f172a; font-size: 12px; font-weight: 700; margin-bottom: 4px;">
                Need Assistance or Have Questions?
              </div>
              <p style="color: #64748b; font-size: 11px; line-height: 1.5; margin: 0 0 6px 0;">
                Our HR support team is here to help you throughout your onboarding journey.
              </p>
              <p style="color: #334155; font-size: 11px; line-height: 1.5; margin: 0;">
                <strong>Email:</strong> info@vahlayconsulting.com<br/>
                <strong>Phone:</strong> +91-79-4848-2542
              </p>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>
`;

  const text = `
OFFICIAL ONBOARDING CONFIRMATION — VAHLAY CONSULTING INC.
Welcome to Vahlay Consulting Inc., ${candidateName}!

This email confirms that your joining formalities, profile registration, and documents have been received successfully by our Human Resources department.

APPLICATION OVERVIEW:
- Candidate Name: ${candidateName}
- Registered Email: ${recipientEmail}
- Position Applied: ${jobTitle}
- Preferred Joining: ${preferredJoining}
- Submission Date: ${submissionDate}
- Submission Status: Formalities Received & Logged

WHAT HAPPENS NEXT:
1. Document Verification: Our compliance and onboarding team will review your submitted credentials and verification details.
2. HR Introduction & Briefing: A representative from our HR team will reach out directly with your schedule, orientation guidelines, and next steps.
3. Training & Program Onboarding: You will receive all instructions regarding your 8-day structured training and performance evaluation program.

IMPORTANT COMPANY POLICY REMINDER:
Total Shift Duration is 9.5 hours (8.5 working hours with 1 hour break). In accordance with company policy, personal mobile phones are strictly restricted during active work hours on office premises.

View Your Candidate Profile & Onboarding Dossier:
${targetUrl}

Need Assistance? Email info@vahlayconsulting.com | Phone: +91-79-4848-2542
`;

  try {
    const result = await sendSystemEmail({
      to: recipientEmail,
      routeKey: 'agreements',
      subject,
      text,
      html,
    });
    logger.info(`Pre-joining welcome email sent via SMTP to ${recipientEmail}`, {
      candidateId: candidate._id,
      messageId: result?.messageId,
    });
    return { ok: true, messageId: result?.messageId };
  } catch (err) {
    logger.error(`Failed to send pre-joining welcome email via SMTP to ${recipientEmail}`, {
      candidateId: candidate._id,
      error: err.message,
    });
    return { ok: false, error: err.message };
  }
};

const sendAgreementPackDispatchEmail = async ({ agreements = [], signingUrl }) => {
  const primary = agreements[0];
  const recipientEmail = String(primary?.candidateEmail || '').trim().toLowerCase();
  if (!recipientEmail || !recipientEmail.includes('@')) {
    logger.warn('Skipping agreement pack dispatch email: no valid recipient email provided', {
      recipientEmail,
    });
    return { ok: false, error: 'Recipient email is missing or invalid' };
  }

  const candidateName = escapeHtml(primary.candidateName || 'Valued Colleague');
  const jobTitle = escapeHtml(primary.jobTitle || 'Associate');
  const department = escapeHtml(primary.department || 'Operations');
  const officeLocation = escapeHtml(primary.officeLocation || 'Ahmedabad');
  const targetUrl = signingUrl || `${env.appBaseUrl}/candidate-agreement/${primary._id}`;

  const stepsHtml = agreements
    .map((ag, idx) => {
      const title = escapeHtml(ag.documentTitle || ag.templateName || ag.templateId);
      return `
        <tr>
          <td style="padding: 8px 12px; border-bottom: 1px solid #e2e8f0; color: #0f172a; font-size: 13px;">
            <strong style="color: #2563eb;">Level ${idx + 1}:</strong> ${title}
          </td>
        </tr>`;
    })
    .join('');

  const stepsText = agreements
    .map((ag, idx) => `Level ${idx + 1}: ${ag.documentTitle || ag.templateName || ag.templateId}`)
    .join('\n');

  const subject = 'Action Required: Review & Sign Your 3-Step Onboarding Agreement Pack — Vahlay Consulting';

  const html = `
<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>${subject}</title>
</head>
<body style="margin: 0; padding: 0; background-color: #f1f5f9; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif;">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background-color: #f1f5f9; padding: 32px 16px;">
    <tr>
      <td align="center">
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width: 600px; background-color: #ffffff; border-radius: 12px; border: 1px solid #e2e8f0; box-shadow: 0 4px 6px -1px rgba(0, 0, 0, 0.05);">
          ${getBrandEmailHeader('Official 3-Level Onboarding Agreement Pack', 'Signature Required')}
          <tr>
            <td style="padding: 32px 32px 24px 32px;">
              <h2 style="color: #0f172a; font-size: 18px; font-weight: 700; margin: 0 0 16px 0;">
                Dear ${candidateName},
              </h2>
              <p style="color: #334155; font-size: 14px; line-height: 1.6; margin: 0 0 20px 0;">
                Human Resources has issued your <strong>3-Level Onboarding Agreement Pack</strong> (${jobTitle} · ${department} · ${officeLocation}).
                You will review, digitally sign, and download each document one by one in sequence:
              </p>
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background-color: #f8fafc; border: 1px solid #e2e8f0; border-radius: 8px; margin: 0 0 24px 0;">
                ${stepsHtml}
              </table>
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin: 0 0 20px 0;">
                <tr>
                  <td align="center">
                    <a href="${targetUrl}" target="_blank" style="display: inline-block; background-color: #2563eb; color: #ffffff; text-decoration: none; font-weight: 700; font-size: 14px; padding: 14px 28px; border-radius: 8px;">
                      Start Level 1: Offer Letter &rarr;
                    </a>
                  </td>
                </tr>
              </table>
              <p style="color: #64748b; font-size: 12px; line-height: 1.5; margin: 0;">
                After signing Level 1, your signed copy will download automatically and Level 2 will open right away.
              </p>
            </td>
          </tr>
          ${getBrandEmailFooter()}
        </table>
      </td>
    </tr>
  </table>
</body>
</html>
`;

  const text = `Dear ${primary.candidateName || 'Valued Colleague'},

Human Resources has issued your 3-Level Onboarding Agreement Pack (${primary.jobTitle || 'Associate'} - ${primary.department || 'Operations'}).
You will review, sign, and download each agreement in sequence:

${stepsText}

Start Level 1 here:
${targetUrl}
`;

  try {
    const result = await sendSystemEmail({
      to: recipientEmail,
      routeKey: 'agreements',
      subject,
      text,
      html,
    });
    return { ok: true, messageId: result?.messageId };
  } catch (err) {
    logger.error(`Failed to send agreement pack email via SMTP to ${recipientEmail}`, {
      error: err.message,
    });
    return { ok: false, error: err.message };
  }
};

module.exports = {
  sendAgreementDispatchEmail,
  sendAgreementPackDispatchEmail,
  sendAgreementSignedConfirmationToRecipient,
  sendAgreementSignedAlertToHR,
  sendPreJoiningDispatchEmail,
  sendPreJoiningWelcomeEmail,
};
