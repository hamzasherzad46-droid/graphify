import { B, Bullets, DocPage, H, L, P, UPDATED } from '@/components/doc';

/** Terms of use and community rules, in the app and at /terms on the web. */
export default function Terms() {
  return (
    <DocPage
      title="Community rules"
      updated={UPDATED}
      intro="UniCircle is a place for students to plan, study and meet people at their own university. By using it you agree to these rules and terms. There’s no tolerance for objectionable content or abusive users."
    >
      <H>Be a good member of your circle</H>
      <P>Never post, send or put in your profile, a group or a flatmate listing:</P>
      <Bullets
        items={[
          'Bullying, harassment, threats or intimidation.',
          'Racism, hate or discrimination against anyone for who they are.',
          'Sexual content or nudity, or anything sexual involving someone under 18.',
          'Violence, gore, terrorism or extremism, or encouraging self-harm.',
          'Spam, scams, fake profiles, or pretending to be someone else.',
          'Anything illegal, including selling drugs or weapons, and other people’s private information.',
        ]}
      />

      <H>Keeping people safe</H>
      <Bullets
        items={[
          <><B>Report:</B> on anyone’s profile or in a chat, tap Report. In a group, press and hold a message, or report the group from its details. Reports are private and go to the UniCircle team.</>,
          <><B>Block:</B> blocking hides you from each other straight away. They can’t find you, add you or message you, and they aren’t told.</>,
          <><B>Filtering:</B> names, courses, group names and flatmate listings can’t include swearing, sexual words or slurs, and slurs are hidden in messages.</>,
          <><B>Groups:</B> groups are only for students at the same university. Whoever runs a society or study group can delete messages and remove people, and they’re responsible for keeping it to these rules. A society is made by students, not by the university.</>,
          <><B>What we do:</B> we aim to review reports within 24 hours. We can remove content and suspend accounts that break these rules, and if three different people report someone in a week, their account is paused until we’ve looked.</>,
        ]}
      />

      <H>Your account</H>
      <Bullets
        items={[
          'You must be a student at the university you confirm, and aged 16 or over.',
          'Use your real name. One person, one account.',
          'Keep your phone secure: your account lives on it.',
          'You can delete your account at any time in Profile.',
        ]}
      />

      <H>Recording lectures</H>
      <P>Only record lectures you have permission to record, and follow your university’s rules. Recordings are for your own study, so don’t share them.</P>

      <H>Money and study tools</H>
      <P>
        “Safe to spend today” is worked out from what you type in. If a bill, a date or your balance is missing or wrong, the number will be too, so check your bank before a big spend. Money tips, summaries, flashcards and quizzes are there to help, not professional financial or academic advice. Check anything important with your university or Student Finance.
      </P>

      <H>UniCircle AI and Plus</H>
      <P>
        UniCircle AI can get things wrong, so check anything important against your lecture materials. Don’t hand in AI output as your own work: follow your university’s rules on AI.
      </P>
      <P>
        UniCircle Free includes a monthly allowance of AI. UniCircle Plus gives a bigger allowance and extra tools, for the price shown before you pay (£4.99 a month or £39.99 a year).
        Payments are taken by Stripe. Plus renews automatically until you cancel. You can cancel any time in <B>Profile → Plan and AI</B>, and you keep Plus until the end of the period
        you’ve paid for. Allowances reset on the 1st of each month and unused AI doesn’t carry over. Nothing here affects your legal rights as a consumer, including to a refund where the
        law gives you one; to ask, use Contact us.
      </P>

      <H>The service</H>
      <P>
        UniCircle is provided as it is. We work to keep it running and safe but can’t promise it will always be available or error-free. To the extent the law allows, we aren’t liable for
        indirect losses from using it. Nothing here affects your legal rights as a consumer.
      </P>
      <P>
        If you break these rules we may suspend or remove your account. We may update these rules; we’ll show the date at the top and tell you in the app about important changes. These terms
        are governed by the law of England and Wales.
      </P>

      <H>Contact</H>
      <P>
        Questions, or something we should know about? <L to="/support">Contact us</L>. See also our <L to="/privacy">Privacy policy</L>.
      </P>
    </DocPage>
  );
}
