import { Link } from 'react-router-dom';
import { SEOHead } from '../components/SEOHead';
import { Navbar } from '../components/Navbar';
import { Footer } from '../components/Footer';
import { CONTACT_INFO } from '@/constants/contact';

const privacySections = [
  {
    title: 'Information we collect',
    rules: [
      { title: 'Reservation enquiries', body: 'When you submit a booking request, we collect the details needed to respond and plan your event, such as your name, phone number, event date, guest count, and booking preferences.' },
      { title: 'Website use', body: 'We use cookies and aggregated analytics to understand website performance and improve the booking experience. You can change cookie preferences at any time.' },
    ],
  },
  {
    title: 'How we use information',
    rules: [
      { title: 'Venue service', body: 'We use reservation information to answer enquiries, confirm availability, prepare quotations, and coordinate a booked event.' },
      { title: 'Service improvement', body: 'We use aggregated website measurements to maintain, secure, and improve the website. We do not sell personal information.' },
    ],
  },
  {
    title: 'Sharing and security',
    rules: [
      { title: 'Limited sharing', body: 'We share information only with people and providers involved in operating Dream Avenue, where required by law, or when you ask us to do so.' },
      { title: 'Safeguards', body: 'Access to operational records is restricted to authorised staff. We use role-based access controls and retain information only for as long as it is needed for venue operations, legal requirements, or dispute resolution.' },
    ],
  },
  {
    title: 'Your choices',
    rules: [
      { title: 'Access, correction, or deletion request', body: 'You may ask about the information we hold, request a correction, or request deletion where legally permitted. Contact us using the details below; we may need to verify your identity before acting.' },
    ],
  },
];

export default function PrivacyPolicy() {
  return (
    <div className="editorial-page public-theme policy-page">
      <SEOHead title="Privacy Policy | Dream Avenue Event Hall" description="How Dream Avenue Event Hall handles reservation and website information." url="https://dream-avenue.in/privacy-policy" />
      <Navbar />
      <main className="policy-main">
        <header className="policy-hero"><div><p className="policy-kicker">Dream Avenue Event Hall</p><h1>Your information, handled with care.</h1><p>This policy explains what we collect when you use our website or request a reservation, and how to contact us about it.</p></div></header>
        <div className="policy-sections">
          {privacySections.map((section) => (
            <section className="policy-section" key={section.title}>
              <h2>{section.title}</h2>
              <ol>{section.rules.map((rule) => <li key={rule.title}><h3>{rule.title}</h3><p>{rule.body}</p></li>)}</ol>
            </section>
          ))}
        </div>
        <section className="policy-closing">
          <div><h2>Privacy question or request?</h2><p>Contact the Dream Avenue team and include enough detail for us to locate your enquiry.</p></div>
          <div><a href={`mailto:${CONTACT_INFO.emails.primary}`}>Email Dream Avenue</a><Link to="/terms-and-conditions">Read terms &amp; policies</Link></div>
        </section>
      </main>
      <Footer />
    </div>
  );
}
