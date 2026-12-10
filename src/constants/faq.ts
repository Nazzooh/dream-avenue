import type { FAQItemSchema } from '@/components/SEOHead';

export interface FAQItem extends FAQItemSchema {
  id: 'cleaning' | 'plastic' | 'tableware' | 'vendors' | 'power' | 'booking';
}

export const FAQ_ITEMS: FAQItem[] = [
  {
    id: 'cleaning',
    question: 'What is the mandatory floor cleaning fee?',
    answer: 'A mandatory floor cleaning service fee of ₹3,000 is included with every booking. This ensures our dedicated housekeeping staff performs industrial-grade sanitation, deep cleaning, and trash clearance before and immediately after your event so the hall is pristine.',
  },
  {
    id: 'plastic',
    question: 'What is your eco-friendly zero-plastic policy?',
    answer: 'Dream Avenue Event Hall strictly prohibits single-use plastic bottles, disposables, and non-biodegradable decorations. We provide water dispensers and encourage sustainable celebration practices to protect our local environment.',
  },
  {
    id: 'tableware',
    question: 'Do you offer sustainable plate rentals?',
    answer: 'Yes! To support zero-plastic dining, we offer high-grade reusable ceramic/melamine plates for rent directly at the venue: Large dining plates at ₹3.50 each and Small dessert/snack plates at ₹2.50 each.',
  },
  {
    id: 'vendors',
    question: 'Can we bring external caterers and decorators?',
    answer: 'Absolutely. You are welcome to hire external catering teams and decorators of your choice. Our venue includes a dedicated food preparation area with running water and service counters to assist your culinary team.',
  },
  {
    id: 'power',
    question: 'Is continuous power backup provided?',
    answer: 'Yes. We operate a heavy-duty industrial generator backup system ensuring zero disruption to lighting, audio staging, and air-conditioning systems throughout your entire event.',
  },
  {
    id: 'booking',
    question: 'How do I confirm my reservation after booking online?',
    answer: 'Once you submit your booking request online, an instant Digital Booking Pass is generated. You can tap the direct WhatsApp Concierge link to finalize timings, package specifics, and security deposit with our venue manager.',
  },
];
