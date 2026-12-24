import { B, Bullets, DocPage, H, L, P, UPDATED } from '@/components/doc';

/**
 * The privacy policy, in the app and at /privacy on the web (the App Store's privacy policy link).
 * Written to UK GDPR (articles 13 and 14) and Apple's guideline 5.1. Every promise here is kept by
 * the app or the server: if one changes, change this page too.
 */
export default function Privacy() {
  return (
    <DocPage
      title="Privacy policy"
      updated={UPDATED}
      intro="UniCircle keeps as much as it can on your phone and collects only what it needs to work. This page explains exactly what leaves your phone, who can see it, who handles it, how long it’s kept and how to get it or delete it."
    >
      <H>The short version</H>
      <Bullets
        items={[
          <><B>No ads, no tracking, no selling.</B> We don’t show ads, we don’t track you across other apps or websites, and we never sell or rent your data to anyone.</>,
          <><B>Only what’s needed.</B> We don’t ask for your phone number, contacts, date of birth or anything sensitive, and we don’t keep your university email address.</>,
          <><B>Your choice.</B> UniCircle AI only runs if you say yes, and you can switch it off at any time.</>,
          <><B>Yours to take or delete.</B> Download everything we hold about you, or delete your account and all of it, in Profile, at any time.</>,
          <><B>Not kept forever.</B> Accounts nobody opens for 2 years are deleted automatically, with everything in them.</>,
        ]}
      />

      <H>Who we are</H>
      <P>
        UniCircle is run by an independent developer in the United Kingdom (“we”, “us”). We decide how your data is used, which makes us the data controller under UK data protection law
        (the UK GDPR and the Data Protection Act 2018). You can reach us at any time with <L to="/support">Contact us</L>.
      </P>

      <H>What stays on your phone</H>
      <P>These are saved only on your device and never sent to us:</P>
      <Bullets
        items={[
          'Lecture recordings (the audio itself), unless you choose to have one transcribed by UniCircle AI (see below).',
          'Everything in Money: the bank balance you type in, your loan, wages, bills, spending and savings. UniCircle isn’t connected to your bank. If you switch on Money reminders in the web version, we’re told which day to remind you, never an amount or a name (see Notifications).',
          'Your profile photo.',
          'Your location. It’s used on your phone to show you on the campus map and to work out walking directions. It’s never sent to UniCircle.',
        ]}
      />
      <P>
        On the web version, live captions while recording use your browser’s own speech recognition, which your browser’s maker may process (for example Apple for Safari). In the iPhone app,
        recordings stay on your phone.
      </P>

      <H>What we keep on our server</H>
      <P>Circle (friends, messages, groups and flatmates) and your backup need a server. For those we keep:</P>
      <Bullets
        items={[
          <><B>Your profile:</B> name, university, course and year.</>,
          <><B>Friends and requests,</B> and people you’ve blocked.</>,
          <><B>Messages</B> between you and a friend: the latest 1,000 in each conversation.</>,
          <><B>Groups you’re in</B> and the messages written there: the latest 1,000 in each group.</>,
          <><B>Your flatmate listing,</B> if you add one, while it’s switched on.</>,
          <><B>A fingerprint of your university email.</B> We use your email once to send your 6-digit code and don’t store the address. We keep only a one-way fingerprint of it, so one email can confirm only one account and the address can’t be worked out from it.</>,
          <><B>Your study backup,</B> once you’ve confirmed your university email: modules, timetable, deadlines, reminders, exams and revision plans, holidays, how much you like to study, lecture transcripts and summaries, flashcards, quizzes, focus sessions and mock exam results. Recordings, Money and photos aren’t backed up.</>,
          <><B>Your plan:</B> how many times you’ve used each AI tool this month (just the numbers, not what you asked), and, if you buy Plus, its status, price and renewal date and Stripe’s customer number for you. We never see or store your card details.</>,
          <><B>Notifications, if you turn them on:</B> what you want to be told about, an address for each device from its push service (what lets a notification reach it), and in the web version the words and times of your next reminders (deadlines, classes, studying, and Money if you switch it on) and when your focus timer ends, until each is sent.</>,
          <><B>Which phones are signed in,</B> as a random sign-in key for each (stored scrambled), and when you last opened UniCircle.</>,
          <><B>Reports</B> you make or that are made about you, with the messages they’re about, so we can check them.</>,
          <><B>Crash reports:</B> if the app goes wrong, the error and the screen it happened on (never what you typed).</>,
          <><B>Your IP address,</B> briefly, only to stop abuse such as too many sign-ups, codes or messages.</>,
        ]}
      />
      <P>
        We don’t ask for sensitive information, such as your health, religion, ethnicity, politics or sexuality. Please don’t put it in your profile or messages. Who is in a society is never
        shown, because a society can say something personal about you.
      </P>

      <H>Who can see what</H>
      <Bullets
        items={[
          <><B>Students at your university</B> (confirmed by their university email) can see your name, university, course and year, friends you have in common with them, and your flatmate listing if it’s on. People in a group with you see what you write there.</>,
          <><B>Only your friends</B> can see when you’re online.</>,
          <><B>A private study group</B> sees its members and their messages. Only people with its code can join.</>,
          <><B>Messages to a friend</B> are shown only to the two of you. They aren’t end-to-end encrypted: they’re kept on our server so they reach you on any phone.</>,
          <><B>The UniCircle team</B> sees what’s in a report, and can look into a group to deal with one. We don’t read your messages otherwise.</>,
          <><B>Nobody else.</B> Students at other universities can’t find you, and nothing is public on the internet.</>,
        ]}
      />

      <H>When you use UniCircle AI</H>
      <P>
        UniCircle AI (summaries, flashcards, quizzes, mock exams and their marking, answers, revision plans and transcription) only runs when you use it, after you’ve confirmed your university email and said
        yes to it. Then the notes, question, written answer or recording it needs are sent to our server and processed by <B>Cloudflare Workers AI</B>, and the result comes back to your phone. We don’t keep
        your notes, recordings or the AI’s answers on our server (apart from anything you choose to back up), and they aren’t used to train AI models.
      </P>
      <P>
        You can switch UniCircle AI off at any time in <B>Profile → Plan and AI</B>. Then nothing is sent, and the study tools run on your phone instead.
      </P>

      <H>Notifications</H>
      <P>
        Notifications are off until you turn them on in <B>Profile → Notifications</B>, and your phone asks you first. They’re only sent while you’re not using UniCircle, and only for what you’ve
        switched on. Each one goes through your device’s push service: Apple, Google, Mozilla or Microsoft for the web version (encrypted so only your device can read it), and Expo with Apple or
        Google for the apps. To keep messages off your lock screen, turn off <B>Show message text</B>. Turning notifications off, or deleting your account, removes your device’s address from our
        server.
      </P>
      <P>
        <B>Study reminders</B> are worked out on your phone from your deadlines, your free time and when you’ve studied before. We don’t build a profile of you to do it. <B>Money reminders</B> are off
        until you switch them on. In the web version our server has to send them, so it’s told the day and a general sentence such as “A bill leaves tomorrow”: never an amount, a name or your balance.
        In the apps they’re set on your phone and we’re told nothing.
      </P>

      <H>Your university timetable link</H>
      <P>
        If you link your university timetable, the link is saved on your phone (it isn’t backed up) and UniCircle checks it every few hours to keep your classes up to date. The iPhone app downloads it
        directly from your university. Web browsers can’t download another website’s calendar, so in the web version our server downloads it for you and passes it straight back; we don’t keep the
        link or the timetable. To stop, remove the link in <B>Add → Calendar</B> or delete the classes it added.
      </P>

      <H>Who handles it for us</H>
      <P>These companies process data for us, only on our instructions and under contracts that protect it:</P>
      <Bullets
        items={[
          <><B>Cloudflare</B> runs our server, stores the data above and runs UniCircle AI.</>,
          <><B>Brevo</B> sends the 6-digit code emails, and sends reports and Contact us messages to our team.</>,
          <><B>Stripe</B> takes payments for Plus. It handles your card and billing details under its own privacy policy, and keeps payment records for as long as the law requires.</>,
          <><B>Render</B> hosts the web version of UniCircle.</>,
          <><B>Expo</B> passes notifications to the UniCircle apps. <B>Apple, Google, Mozilla</B> and <B>Microsoft</B> deliver notifications to devices, if you turn them on.</>,
          <><B>OpenFreeMap</B> supplies map pieces for the area you look at, and <B>OpenStreetMap</B> answers place searches you type. They see your IP address and the area or place asked for, not who you are.</>,
        ]}
      />
      <P>
        We don’t share your data with anyone else, except where the law requires it (for example a court order), or to protect someone from serious harm. If UniCircle is ever sold or passed
        on, your data would go with it only under this policy, and we’d tell you first.
      </P>
      <P>Links in Money (railcards, discounts, Student Finance) open other websites, which have their own privacy policies.</P>

      <H>Data outside the UK</H>
      <P>
        Some of these companies store or process data outside the UK, including in the European Union and the United States. When they do, it’s protected the way UK law requires: by the UK’s
        adequacy rules (including the UK–US data bridge) or by the UK’s standard contract terms for international transfers.
      </P>

      <H>Our legal reasons</H>
      <Bullets
        items={[
          <><B>To provide what you asked for</B> (contract): your account, friends, messages, groups, flatmate listing, backup and Plus.</>,
          <><B>Your consent:</B> UniCircle AI, notifications, and the microphone, photos and location on your phone. You can withdraw it at any time, in Profile or your phone’s Settings.</>,
          <><B>Keeping UniCircle safe and working</B> (legitimate interests): checking you’re a student, reports, blocking, the word filter, limits on abuse, crash reports and deleting old data. We’ve checked these are fair to you, and you can object (see Your rights).</>,
          <><B>The law</B> (legal obligation): payment records, and answering lawful requests.</>,
        ]}
      />

      <H>How long we keep it</H>
      <Bullets
        items={[
          <><B>Your account and everything in it:</B> until you delete it. If you don’t open UniCircle for 2 years, we delete it automatically (unless you’re still paying for Plus).</>,
          <><B>Messages:</B> the latest 1,000 in each conversation or group; older ones are deleted automatically.</>,
          <><B>6-digit codes:</B> 15 minutes.</>,
          <><B>IP address records:</B> deleted within a day.</>,
          <><B>Crash reports:</B> 90 days.</>,
          <><B>Reports:</B> 1 year, or until either account is deleted. Report and Contact us emails to our team are deleted within a year of being dealt with.</>,
          <><B>AI usage counts:</B> this month and the 12 before it.</>,
          <><B>Notification addresses:</B> until you turn notifications off, delete your account, or the device stops accepting them. Reminders are deleted as each is sent.</>,
          <><B>Suspended accounts:</B> the email fingerprint is kept for 2 years after a suspension for breaking the <L to="/terms">Community rules</L>, so the same email can’t simply sign up again.</>,
        ]}
      />

      <H>Keeping it safe</H>
      <P>
        Everything between the app and our server is encrypted in transit (HTTPS). We don’t use passwords at all, so there are none to leak. Sign-in keys and email fingerprints are stored only
        in scrambled (hashed) form, so they’re useless if copied. Only the UniCircle team can reach the server. If a breach ever put your information at risk, we’d tell the Information
        Commissioner’s Office within 72 hours and tell you without delay.
      </P>

      <H>Decisions made automatically</H>
      <P>
        A few things happen automatically to keep people safe: names and messages with banned words are refused or starred out, and if three different people report someone within a week,
        that account is paused until a person has looked at it. None of this is permanent without a human checking. If it affects you, <L to="/support">contact us</L> and a person will review it.
      </P>

      <H>Your rights</H>
      <P>Under UK data protection law you can:</P>
      <Bullets
        items={[
          <><B>Get a copy</B> of your data: Profile → <B>Download my data</B>, straight away, in a file you can take elsewhere.</>,
          <><B>Correct it:</B> change your name, course and year in Profile.</>,
          <><B>Delete it:</B> Profile → <B>Delete account</B>. If you have Plus, it’s cancelled first. Your account, backup, friends, requests, listing, reports, the conversations you’re in and your group messages are deleted from our server straight away, and UniCircle is cleared on your phone.</>,
          <><B>Object to</B> or <B>restrict</B> how we use it, or <B>withdraw consent</B> (switch off UniCircle AI in Profile → Plan and AI, notifications in Profile → Notifications, or permissions in your phone’s Settings).</>,
        ]}
      />
      <P>
        For anything else, <L to="/support">contact us</L>. We’ll answer within one month and won’t charge you. If you’re not happy with our answer, you can complain to the Information
        Commissioner’s Office: ico.org.uk or 0303 123 1113.
      </P>

      <H>Age</H>
      <P>
        UniCircle is for university students aged 16 and over, and we don’t knowingly let anyone younger use it. If you think someone under 16 has an account, <L to="/support">tell us</L> and we’ll
        delete it.
      </P>

      <H>The web version</H>
      <P>
        The web version saves your data in your browser’s own storage on your device, as the iPhone app does on your phone. It doesn’t use advertising or analytics cookies, or any other trackers. A small background script (a service worker) is added only to show notifications you’ve turned on.
      </P>

      <H>Changes</H>
      <P>If we change this policy, we’ll update this page and the date at the top. If a change affects how your data is used, we’ll tell you in the app before it happens.</P>

      <H>Contact</H>
      <P>
        Questions about privacy, or want to use your rights? <L to="/support">Contact us</L>.
      </P>
    </DocPage>
  );
}
