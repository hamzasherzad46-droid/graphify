import { B, Bullets, DocPage, H, L, P, UPDATED } from '@/components/doc';

/** The privacy policy, in the app and at /privacy on the web (the App Store's privacy policy link). */
export default function Privacy() {
  return (
    <DocPage
      title="Privacy policy"
      updated={UPDATED}
      intro="UniCircle keeps as much as it can on your phone. This page explains what leaves it, who handles it, how long it’s kept and how to delete it. We don’t show ads, we don’t track you across other apps or websites, and we never sell your data."
    >
      <H>What stays on your phone</H>
      <P>These are saved only on your device and never sent to us:</P>
      <Bullets
        items={[
          'Lecture recordings (the audio itself), unless you use UniCircle AI to transcribe one (see below).',
          'Everything in Money: your budget, spending and savings.',
          'Your profile photo.',
          'Your location. It’s used on your phone to show you on the campus map and to work out walking directions, and it’s never sent to UniCircle.',
        ]}
      />
      <P>
        On the web version, live captions while recording use your browser’s own speech recognition, which your browser’s maker may process (for example Apple for Safari). In the iPhone app,
        recordings stay on your phone.
      </P>

      <H>When you use UniCircle AI</H>
      <P>
        UniCircle AI (summaries, flashcards, quizzes, mock exams, answers, revision plans and transcription) only runs when you use it, and only after you’ve confirmed your university
        email. When you do, the notes, question or recording it needs are sent to our server and processed by <B>Cloudflare Workers AI</B>. The result comes back to your phone. We don’t keep
        your notes, recordings or the AI’s answers on our server, and they aren’t used to train AI models.
      </P>
      <P>
        To keep to your plan’s monthly allowance, we count how many times you’ve used each AI tool this month (just the numbers, not what you asked). If you don’t confirm your email, or your
        allowance runs out, the study tools run on your phone instead and nothing is sent.
      </P>

      <H>What we keep on our server</H>
      <P>Circle (friends, messages, groups and flatmates) needs a server so people can reach each other. For that we keep:</P>
      <Bullets
        items={[
          <><B>Your profile:</B> name, university, course and year. Other students at your university can see these.</>,
          <><B>Friends and requests,</B> and people you’ve blocked.</>,
          <><B>Messages:</B> the latest 1,000 in each conversation. Only you and the person you’re talking to can read them in the app.</>,
          <><B>Groups you’re in</B> and the messages written there (the latest 1,000 in each group). Group messages can be read by the group’s members, all at your university. Who is in a society isn’t shown to anyone; a private study group’s members can see each other.</>,
          <><B>Your flatmate listing,</B> if you add one, shown to students at your university while it’s visible.</>,
          <><B>Your university email:</B> used once to send your 6-digit code. We don’t store the address itself, only a one-way fingerprint of it, so one email can only confirm one account.</>,
          <><B>Reports</B> you make or that are made about you, including recent messages from the person reported, so we can check them.</>,
          <><B>Your IP address,</B> briefly, to stop abuse such as too many sign-ups or codes. These records are deleted within a day.</>,
          <><B>Which phones are signed in</B> to your account, as a random sign-in key for each, so you can use UniCircle on a new phone without losing your friends and messages.</>,
          <><B>Your Plus subscription,</B> if you buy one: its status, price and renewal date, and Stripe’s customer number for you. We never see or store your card details.</>,
          <><B>Your study backup,</B> once you’ve confirmed your university email: modules, timetable, deadlines, reminders, exams and revision plans, lecture transcripts and summaries, flashcards, quizzes, focus sessions and mock exam results. It keeps them safe and puts them on any phone you sign in on. Recordings, Money and photos aren’t backed up.</>,
          <><B>AI usage counts:</B> how many AI summaries, quizzes and so on you’ve used each month, to apply your plan’s allowance.</>,
          <><B>Crash reports:</B> if the app goes wrong, the error message and the screen it happened on (never what you typed). We keep the latest 500 to fix bugs.</>,
        ]}
      />

      <H>Who handles it for us</H>
      <Bullets
        items={[
          <><B>Cloudflare</B> runs our server, stores the data above and runs UniCircle AI (Workers AI).</>,
          <><B>Stripe</B> takes payments for Plus. When you pay, Stripe handles your card and billing details under its own privacy policy, and keeps payment records as the law requires.</>,
          <><B>Brevo</B> sends the 6-digit code emails, and emails reports and messages you send us to our team.</>,
          <><B>Render</B> hosts the web version of UniCircle.</>,
          <><B>OpenFreeMap</B> supplies map pieces for the area you look at, and <B>OpenStreetMap</B> answers place searches you type. They see your IP address and what area or place was asked for, not who you are.</>,
        ]}
      />
      <P>Links in Money (railcards, discounts, Student Finance) open other websites, which have their own privacy policies.</P>

      <H>Why we use it</H>
      <P>
        We use your data only to run UniCircle for you: to let students at your university find and message each other, to keep Circle to real students, and to keep people safe. Under UK
        data protection law, that’s providing the service you asked for (contract) and keeping it safe (legitimate interests).
      </P>

      <H>How long we keep it</H>
      <P>
        We keep your account until you delete it. Messages beyond the latest 1,000 in a conversation are deleted automatically. If an account is suspended for breaking the{' '}
        <L to="/terms">Community rules</L>, we keep the fingerprint of its university email so it can’t simply sign up again.
      </P>

      <H>Deleting your account</H>
      <P>
        Go to <L to="/profile">Profile</L> and tap <B>Delete account</B>. If you have Plus, it’s cancelled first so you’re not charged again. This deletes your account, study backup, friends, requests, flatmate listing, reports and every conversation you’re in from our server
        straight away, and clears UniCircle on your phone.
      </P>

      <H>Your rights</H>
      <P>
        You can get a copy of your data at any time: go to <L to="/profile">Profile</L> and tap <B>Download my data</B>. You can also ask us to correct or delete it, or object to how we use it. Use <L to="/support">Contact us</L>. If you’re not happy with our answer, you can complain
        to the Information Commissioner’s Office (ico.org.uk).
      </P>

      <H>Age</H>
      <P>UniCircle is for university students aged 16 and over.</P>

      <H>Changes</H>
      <P>If we change this policy, we’ll update this page and the date at the top. If a change affects how your data is used, we’ll tell you in the app first.</P>

      <H>Contact</H>
      <P>
        Questions about privacy? <L to="/support">Contact us</L>.
      </P>
    </DocPage>
  );
}
