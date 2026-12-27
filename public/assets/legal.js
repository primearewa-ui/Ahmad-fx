/* Socio — legal documents shown in the sign-up page and in the ⋯ menu.
   Terms & Conditions: your text (effective 19 November 2026), renamed to Socio.
   Privacy Policy + Community Guidelines: starter texts written to match what the app really does.
   Have a lawyer review all three before you launch publicly. */
(function () {
  'use strict';
  const S = window.Socio = window.Socio || {};
  const ul = items => '<ul>' + items.map(i => '<li>' + i + '</li>').join('') + '</ul>';
  const sec = (n, t, body) => '<h3>' + n + '. ' + t + '</h3>' + body;

  const terms =
    '<p class="legal-date"><strong>Effective Date:</strong> 19 November 2026</p>' +
    '<p>Welcome to Socio! By accessing or using Socio, you agree to these Terms &amp; Conditions. Please read them carefully before using our platform.</p>' +
    sec(1, 'Acceptance of Terms',
      '<p>By creating an account, browsing, uploading content or using Socio services, you agree to follow these Terms &amp; Conditions and our Privacy Policy.</p><p>If you do not agree, you must stop using the platform.</p>') +
    sec(2, 'User Accounts', ul([
      'You must provide accurate registration information.', 'You are responsible for protecting your password and account.',
      'Do not impersonate another person.', 'Do not create accounts for fraudulent purposes.',
      'You must notify us if you suspect unauthorized access.', 'Socio may suspend accounts that violate these terms.'])) +
    sec(3, 'Posting and User-Generated Content',
      '<p>Users may upload:</p>' + ul(['Photos and images.', 'Videos and reels.', 'Text posts and stories.', 'Links and attachments.', 'Comments and reactions.']) +
      '<p>You remain responsible for everything you publish.</p><p>You must not publish:</p>' +
      ul(['Illegal content.', 'Threats, harassment or bullying.', 'Hate speech or discriminatory content.', 'Fraudulent advertisements.', 'Malware or harmful links.',
        'Private information belonging to others without permission.', 'Sexually exploitative content or content involving child abuse.'])) +
    sec(4, 'Socio Studio – Photo and Video Editor',
      '<p>Socio Studio allows users to edit content before publishing.</p><p>Available tools may include:</p>' +
      ul(['Video trimming and cropping.', 'Filters and color adjustments.', 'Text, stickers and emojis.', 'Music and audio.', 'Effects and transitions.', 'Website links and attachments.', 'Captions and hashtags.']) +
      '<p>Users agree that:</p>' +
      ul(['They have permission to edit and upload the material they use.', 'They will not use copyrighted music, images or videos without the necessary rights.',
        'They will not edit content to impersonate, defraud or maliciously mislead others.', 'They are responsible for the final content they publish.']) +
      '<p>Socio does not automatically own the content created by users.</p>') +
    sec(5, 'Copyright and Intellectual Property',
      '<p>You retain ownership of content you create and upload.</p><p>By publishing content, you grant Socio a non-exclusive, worldwide, royalty-free licence to host, store, display, reproduce and distribute that content as necessary to operate and promote the platform.</p><p>You must respect the intellectual property rights of other creators.</p><p>We may remove content following valid copyright complaints.</p>') +
    sec(6, 'External Links',
      '<p>Users may add external website links to posts and profiles.</p><p>Socio:</p>' +
      ul(['Does not guarantee the safety or accuracy of external websites.', 'Is not responsible for third-party website content.', 'May restrict dangerous, fraudulent or malicious links.']) +
      '<p>Users should exercise caution when opening external links.</p>') +
    sec(7, 'Messaging and Communication',
      '<p>Users must not use private messages, voice calls or video calls to:</p>' +
      ul(['Harass or threaten others.', 'Send fraudulent messages.', 'Distribute malware.', 'Conduct scams or illegal activities.', 'Share private conversations without appropriate permission.']) +
      '<p>Socio may investigate reported abuse in accordance with its Privacy Policy and applicable law.</p>') +
    sec(8, 'Privacy and Data Protection',
      '<p>We may process information necessary to provide Socio services, including:</p>' +
      ul(['Account information.', 'Profile information.', 'Uploaded content.', 'Messages and interactions.', 'Device and technical information.', 'Usage and security information.']) +
      '<p>We will explain our data collection, use, retention and sharing practices in our Privacy Policy.</p>') +
    sec(9, 'Notifications and Public Content',
      '<p>Depending on your privacy settings, your content may be visible to other users.</p><p>You are responsible for choosing the correct audience before publishing posts, stories and other content.</p>') +
    sec(10, 'Monetization, Wallet and Gifts',
      '<p>If monetization becomes available:</p>' +
      ul(['Users must satisfy applicable eligibility requirements.', 'Earnings must comply with platform rules.', 'Fraudulent transactions are prohibited.', 'Withdrawals may require identity and payment verification.', 'Socio may investigate suspicious financial activity.']) +
      '<p>Specific payment conditions and fees will be disclosed separately before users participate.</p>') +
    sec(11, 'Advertising and Promotions',
      '<p>Users must not publish misleading advertisements, fraudulent promotions or prohibited products.</p><p>Socio may remove advertisements that violate its policies.</p>') +
    sec(12, 'Account Suspension and Termination',
      '<p>Socio may restrict, suspend or terminate accounts for:</p>' +
      ul(['Repeated violations.', 'Fraudulent activities.', 'Security threats.', 'Copyright infringement.', 'Harassment and abuse.', 'Illegal activities.']) +
      '<p>Where appropriate, users may be given an opportunity to appeal moderation decisions.</p>') +
    sec(13, 'Reporting and Moderation',
      '<p>Users can report:</p>' + ul(['Accounts.', 'Posts and videos.', 'Comments.', 'Messages.', 'Fraudulent activities.']) +
      '<p>Socio may review reports and take appropriate action.</p>') +
    sec(14, 'Service Availability',
      '<p>We aim to keep Socio available and reliable. However, temporary interruptions may occur due to maintenance, technical problems or circumstances beyond our control.</p>') +
    sec(15, 'Limitation of Liability',
      '<p>To the extent permitted by applicable law, Socio is not responsible for user-generated content, third-party services, unauthorized user conduct or indirect losses resulting from platform use.</p><p>Nothing in these terms excludes liability that cannot legally be excluded.</p>') +
    sec(16, 'Changes to These Terms',
      '<p>Socio may update these Terms &amp; Conditions when necessary.</p><p>Users will be notified of important changes through the platform or other appropriate communication channels.</p><p>Continued use after changes take effect constitutes acceptance where permitted by law.</p>') +
    sec(17, 'Governing Law',
      '<p>These Terms &amp; Conditions are subject to applicable laws and regulations. If Socio is operated in Nigeria, relevant Nigerian laws, including applicable data protection and consumer protection requirements, must be considered.</p>') +
    sec(18, 'Contact and Support',
      '<p>For questions, complaints or legal concerns, contact the Socio support team through <em>Help &amp; Support</em> in the ⋯ menu.</p>') +
    '<p style="margin-top:18px"><strong>Thank you for being part of Socio.</strong><br><em>Connect. Create. Share. Discover.</em></p>';

  const privacy =
    '<p class="legal-date"><strong>Effective Date:</strong> 19 November 2026</p>' +
    '<p>This Privacy Policy explains what Socio collects, why, and the choices you have.</p>' +
    '<h3>1. What we collect</h3>' + ul([
      '<strong>Account:</strong> email address, username, name, password (stored hashed by our authentication provider) and the date you accepted the Terms.',
      '<strong>Profile:</strong> bio, category, location, profile photo and your privacy settings.',
      '<strong>Content:</strong> posts, reels, stories, drafts you publish, captions, hashtags, links, polls, comments, likes and the files you upload.',
      '<strong>Messages and calls:</strong> private messages and group messages. Voice and video calls travel directly between devices; we only store a line in the chat saying a call happened.',
      '<strong>Device and security:</strong> device name, browser, approximate country, time zone, IP address and the time of each login, so you can review Login Activity.',
      '<strong>Reports and support:</strong> reports you send, support tickets and our replies.']) +
    '<h3>2. How we use it</h3>' + ul([
      'To run the service: show your content, deliver messages, connect calls and Live streams.',
      'To keep people safe: review reports, remove content that breaks the rules, and suspend accounts.',
      'To protect your account: detect unusual logins and support two-factor authentication.',
      'To pay creators: verify eligibility and bank details you choose to submit.']) +
    '<h3>3. Who can see it</h3>' +
    '<p>Your audience setting decides who sees each post (Public, Friends or Private). Private accounts are visible to friends only. Blocked people cannot see you or message you. Staff with admin access can view reports, support tickets and account details needed to moderate the platform.</p>' +
    '<h3>4. Sharing</h3>' +
    '<p>We do not sell your personal information. We use infrastructure providers (hosting, database, storage, email delivery and, if you switch it on, an AI service for chat replies and caption suggestions) to operate Socio. We may disclose information when the law requires it.</p>' +
    '<h3>5. Retention and deletion</h3>' +
    '<p>You can delete posts at any time (they stay in <em>Recently deleted</em> for 30 days, then are removed). You can deactivate your account (hidden until you log in again) or delete it permanently from <em>Account Control</em>, which removes your profile, posts, messages and settings. Some records, such as reports about you, may be kept where needed for safety or legal reasons.</p>' +
    '<h3>6. Your choices</h3>' + ul([
      'Private account, hide online status, who can message you, who can comment, hide follower list.',
      'Block, restrict or mute people.', 'Notification preferences and quiet mode.',
      '<strong>Download your information</strong> from <em>Activity</em>.']) +
    '<h3>7. Children</h3><p>Socio is not intended for children under 13 (or the minimum age in your country). If you believe a child has joined, report the account and we will review it.</p>' +
    '<h3>8. Nigeria and other regions</h3><p>Where Socio operates in Nigeria we aim to follow the Nigeria Data Protection Act 2023. Where other laws apply (for example GDPR), you may have additional rights such as access, correction and objection. Contact us through Help &amp; Support to use them.</p>' +
    '<h3>9. Changes</h3><p>We will tell you in the app when this policy changes in an important way.</p>' +
    '<h3>10. Contact</h3><p>Use <em>Help &amp; Support</em> in the ⋯ menu.</p>';

  const guidelines =
    '<p>Socio is for creating, sharing and connecting. Be kind and be real.</p>' +
    '<h3>Do</h3>' + ul(['Share your own work or content you have the right to use.', 'Credit other creators.', 'Pick the right audience before you publish.', 'Report things that look wrong instead of replying with abuse.']) +
    '<h3>Don\'t</h3>' + ul([
      '<strong>Fake accounts and impersonation</strong> — pretending to be someone else or running fake profiles.',
      '<strong>Harassment and bullying</strong> — targeting, shaming or repeatedly contacting people.',
      '<strong>Inappropriate photos and videos</strong> — sexual content, graphic violence, or anything involving child abuse (zero tolerance, reported to the authorities).',
      '<strong>Spam and scams</strong> — mass messages, fake giveaways, get-rich-quick schemes.',
      '<strong>Copyright infringement</strong> — music, images or videos you do not have rights to.',
      '<strong>Fake advertisements</strong> — misleading promotions and prohibited products.',
      '<strong>Threats and violence</strong> — threatening, inciting or celebrating harm.',
      '<strong>Suspicious links</strong> — phishing, malware, or links that hide where they go.',
      '<strong>Private information</strong> — sharing someone\'s details, photos or conversations without permission.']) +
    '<h3>What happens when rules are broken</h3>' +
    '<p>Reports are reviewed by the Socio team. Depending on the case we may remove content, warn, restrict or suspend an account for a set time, or ban it permanently. If you think we got it wrong, contact <em>Help &amp; Support</em>.</p>';

  S.LEGAL = {
    terms: { title: 'Terms & Conditions', html: terms },
    privacy: { title: 'Privacy Policy', html: privacy },
    guidelines: { title: 'Community Guidelines', html: guidelines },
  };
  S.TERMS_VERSION = '2026-11-19';
})();
