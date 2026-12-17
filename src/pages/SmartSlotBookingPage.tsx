import { useState, useEffect, useMemo, useRef, type KeyboardEvent } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { 
  Calendar as CalendarIcon, 
  Clock, 
  ArrowLeft, 
  ArrowRight, 
  Check, 
  ShieldCheck, 
  User, 
  Phone, 
  Mail, 
  Printer, 
  MessageCircle, 
  Building, 
  Leaf, 
  Utensils, 
} from 'lucide-react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { Navbar } from '../components/Navbar';
import { Footer } from '../components/Footer';
import { SEOHead } from '../components/SEOHead';
import { PublicBookingCalendar } from '../components/PublicBookingCalendar';
import { SlotSelectorGrid, SLOT_OPTIONS, SHORT_DURATION_SLOT } from '../components/slot-booking/SlotSelectorGrid';
import { usePackages } from '@/hooks/usePackages';
import { toast } from 'sonner';
import { createBooking, normalizeTimes } from '@/api/createBooking';
import { isValidBookingMobile, validateBookingInput } from '@/lib/bookingRules';
import { useBookingTermsVersion } from '@/hooks/useBookingTermsVersion';
import { CONTACT_INFO } from '@/constants/contact';
import { usePublicPreferences } from '@/context/PublicPreferences';
import { RollingNumber } from '@/components/motion/RollingNumber';

const MANDATORY_CLEANING_FEE = 3000;
const SHORT_DURATION_PRICE = 26000;
const STANDARD_HALL_PRICE = 30000;

const bookingStepVariants = {
  enter: (direction: 1 | -1) => ({ opacity: 0, x: direction * 18 }),
  center: { opacity: 1, x: 0 },
  exit: (direction: 1 | -1) => ({ opacity: 0, x: direction * -18 }),
};

export default function SmartSlotBookingPage() {
  const { theme } = usePublicPreferences();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const initialDate = searchParams.get('date') || '';
  const initialPackage = searchParams.get('package') || null;
  const initialOccasion = searchParams.get('occasion') || searchParams.get('eventType') || 'normal';
  const initialGuests = searchParams.get('guests') || '300';

  // 1-based Stage Navigation: 1: Date/Slot, 2: Package, 3: Event Details, 4: Contact, 5: Booking Pass
  const [currentStep, setCurrentStep] = useState<number>(1);
  const [stepDirection, setStepDirection] = useState<1 | -1>(1);
  const moveToStep = (step: number) => {
    setStepDirection(step >= currentStep ? 1 : -1);
    setCurrentStep(step);
  };

  // Form selections state
  const [selectedDate, setSelectedDate] = useState<string>(initialDate);
  const [selectedSlot, setSelectedSlot] = useState<string>('full_day');
  const [selectedPackageId, setSelectedPackageId] = useState<string | null>(initialPackage);
  const [eventType, setEventType] = useState<string>(initialOccasion);
  const [guestCount, setGuestCount] = useState<string>(initialGuests);
  const [specialRequests, setSpecialRequests] = useState<string>('');
  const [fullName, setFullName] = useState<string>('');
  const [mobile, setMobile] = useState<string>('');
  const [email, setEmail] = useState<string>('');
  const [termsAccepted, setTermsAccepted] = useState<boolean>(false);
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);
  const { version: termsVersion, loading: termsVersionLoading } = useBookingTermsVersion();
  const requestTokenRef = useRef<{ fingerprint: string; token: string } | null>(null);
  const [isFolioOpen, setIsFolioOpen] = useState(false);

  const handlePackageOptionKeyDown = (event: KeyboardEvent<HTMLButtonElement>) => {
    const direction = event.key === 'ArrowRight' || event.key === 'ArrowDown'
      ? 1
      : event.key === 'ArrowLeft' || event.key === 'ArrowUp'
        ? -1
        : 0;
    if (!direction) return;

    const group = event.currentTarget.closest('[role="radiogroup"]');
    const options = group
      ? Array.from(group.querySelectorAll<HTMLButtonElement>('[role="radio"]'))
      : [];
    if (!options.length) return;

    event.preventDefault();
    const currentIndex = options.indexOf(event.currentTarget);
    const nextIndex = (currentIndex + direction + options.length) % options.length;
    options[nextIndex].focus();
    options[nextIndex].click();
  };

  // Completed booking pass state
  const [bookingConfirmation, setBookingConfirmation] = useState<{
    id: string;
    reference: string;
    date: string;
    slotLabel: string;
    slotTime: string;
    packageName: string;
    basePrice: number;
    cleaningFee: number;
    totalPrice: number;
    guestCount: number;
    fullName: string;
    mobile: string;
  } | null>(null);

  // Packages list
  const { data: packages = [], isSuccess: packagesLoaded } = usePackages();

  useEffect(() => {
    if (packagesLoaded && selectedPackageId && !packages.some((pkg) => pkg.id === selectedPackageId)) {
      setSelectedPackageId(null);
    }
  }, [packages, packagesLoaded, selectedPackageId]);

  const selectedPackage = useMemo(() => {
    if (!selectedPackageId) return null;
    return packages.find((p) => p.id === selectedPackageId) || null;
  }, [packages, selectedPackageId]);

  // Deep-link initial stage jump if date or package already specified
  useEffect(() => {
    if (initialDate && initialPackage) {
      setCurrentStep(3);
    } else if (initialDate) {
      setCurrentStep(1);
    } else if (initialPackage) {
      setCurrentStep(1);
    }
  }, [initialDate, initialPackage]);

  // Price Calculation Logic
  const priceLedger = useMemo(() => {
    let base = 0;
    let label = 'Standard Hall Reservation';

    if (selectedSlot === 'short_duration') {
      base = SHORT_DURATION_PRICE;
      label = 'Short Duration Slot (4–5 Hours)';
    } else if (selectedPackage) {
      const selectedPrice = Number(selectedPackage.price ?? 0);
      base = selectedPrice > 0 ? selectedPrice : STANDARD_HALL_PRICE;
      label = selectedPackage.name;
    } else {
      base = STANDARD_HALL_PRICE;
      label = 'Standard Hall Reservation';
    }

    const cleaning = MANDATORY_CLEANING_FEE;
    const total = base + cleaning;

    return {
      base,
      label,
      cleaning,
      total,
    };
  }, [selectedSlot, selectedPackage]);

  // Active Slot Label
  const activeSlotMeta = useMemo(() => {
    if (selectedSlot === 'short_duration') {
      return SHORT_DURATION_SLOT;
    }
    return SLOT_OPTIONS.find((s) => s.key === selectedSlot) || SLOT_OPTIONS[0];
  }, [selectedSlot]);

  // Handle Mobile Input Sanitization
  const handleMobileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const raw = e.target.value.replace(/\D/g, '');
    let clean = raw.startsWith('91') && raw.length > 10 ? raw.slice(2) : raw;
    clean = clean.slice(0, 10);
    setMobile(clean);
  };

﻿  // Submit Booking
  const handleConfirmReservation = async (e: React.FormEvent) => {
    e.preventDefault();
    if (termsVersionLoading || !termsVersion) {
      toast.error('Current venue terms could not be verified. Please refresh and try again.');
      return;
    }

    const { start, end } = normalizeTimes(selectedSlot);
    const combinedNotes = `Event: ${eventType} | Slot: ${activeSlotMeta.label} (${activeSlotMeta.time}) | Package: ${priceLedger.label}`;
    const bookingPayload = {
        full_name: fullName.trim(),
        mobile: mobile.trim(),
        booking_date: selectedDate,
        start_time: start,
        end_time: end,
        guest_count: Number(guestCount),
        package_id: selectedPackageId,
        special_requests: specialRequests.trim() || null,
        email: email.trim() || null,
        additional_notes: `${combinedNotes} | Floor Cleaning Included (₹3,000) | Est Total: ₹${priceLedger.total.toLocaleString('en-IN')}`,
        user_id: null,
        terms_accepted: termsAccepted,
        terms_version: termsVersion,
      };
    const validationError = validateBookingInput(bookingPayload);
    if (validationError) {
      toast.error(validationError);
      return;
    }

    const fingerprint = JSON.stringify(bookingPayload);
    if (!requestTokenRef.current || requestTokenRef.current.fingerprint !== fingerprint) {
      requestTokenRef.current = { fingerprint, token: crypto.randomUUID() };
    }

    setIsSubmitting(true);

    try {
      const newBooking = await createBooking({
        ...bookingPayload,
        request_token: requestTokenRef.current.token,
      });

      const refId = `DA-${new Date().getFullYear()}-${String(newBooking?.id || Math.floor(1000 + Math.random() * 9000)).slice(-4).toUpperCase()}`;

      setBookingConfirmation({
        id: String(newBooking?.id || refId),
        reference: refId,
        date: selectedDate,
        slotLabel: activeSlotMeta.label,
        slotTime: activeSlotMeta.time,
        packageName: priceLedger.label,
        basePrice: priceLedger.base,
        cleaningFee: priceLedger.cleaning,
        totalPrice: priceLedger.total,
        guestCount: parseInt(guestCount) || 300,
        fullName: fullName.trim(),
        mobile: mobile.trim(),
      });
      requestTokenRef.current = null;

      moveToStep(5);
      toast.success('Reservation request submitted successfully!');
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch (err: any) {
      console.error('Booking failed:', err);
      toast.error('Failed to submit booking', {
        description: err.message || 'Please check your connection and try again.',
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  // WhatsApp Pre-filled link
  const whatsappUrl = useMemo(() => {
    if (!bookingConfirmation) return '#';
    const text = encodeURIComponent(
      `Hello Dream Avenue Concierge! 🌟\n\nI have submitted a venue booking request:\n• Ref: ${bookingConfirmation.reference}\n• Name: ${bookingConfirmation.fullName}\n• Mobile: +91 ${bookingConfirmation.mobile}\n• Date: ${bookingConfirmation.date}\n• Time Slot: ${bookingConfirmation.slotLabel} (${bookingConfirmation.slotTime})\n• Plan: ${bookingConfirmation.packageName}\n• Guests: ${bookingConfirmation.guestCount}\n• Estimated Total: ₹${bookingConfirmation.totalPrice.toLocaleString('en-IN')} (incl. ₹3,000 floor cleaning)\n\nPlease confirm availability and next steps for my reservation.`
    );
    return `https://wa.me/${CONTACT_INFO.phones.whatsapp.replace(/\D/g, '')}?text=${text}`;
  }, [bookingConfirmation]);

  return (
    <div className="editorial-page public-theme booking-route-shell" data-public-theme={theme} style={{ minHeight: '100dvh', background: 'var(--hall-bg)', paddingTop: '90px', display: 'flex', flexDirection: 'column' }}>
      <SEOHead
        title="Reserve Dream Avenue Event Hall | Online Booking Concierge"
        description="Check real-time date availability, select time slots, explore curated packages, and reserve Dream Avenue Event Hall in Calicut with complete transparent pricing."
        keywords="book Dream Avenue Event Hall, wedding hall booking Calicut, event venue availability Kozhikode, Feroke Road venue booking"
        url="https://dream-avenue.in/booking"
        breadcrumbs={[{ name: 'Home', url: '/' }, { name: 'Online Booking', url: '/booking' }]}
      />
      <Navbar />

      <div style={{ maxWidth: '1240px', margin: '0 auto', padding: '0 20px 56px', width: '100%', flex: 1 }}>
        {/* Step Indicator Header (Steps 1-4) */}
        {currentStep < 5 && (
          <div style={{ marginBottom: '40px' }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '16px' }}>
              <button
                type="button"
                onClick={() => {
                  if (currentStep > 1) moveToStep(currentStep - 1);
                  else navigate('/');
                }}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '8px',
                  background: 'transparent',
                  border: 'none',
                  color: '#537517',
                  fontWeight: 600,
                  fontSize: '0.875rem',
                  cursor: 'pointer',
                  padding: '6px 0',
                }}
              >
                <ArrowLeft size={16} />
                <span>{currentStep === 1 ? 'Return to Home' : 'Previous Step'}</span>
              </button>

              <div style={{ fontSize: '0.8125rem', color: '#737E72', fontWeight: 600, letterSpacing: '1px', textTransform: 'uppercase' }}>
                Stage {currentStep} of 4
              </div>
            </div>

            {/* Visual Stepper */}
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: '8px' }}>
              {[
                { step: 1, title: 'Date & Slot' },
                { step: 2, title: 'Package' },
                { step: 3, title: 'Event Details' },
                { step: 4, title: 'Contact & Confirm' },
              ].map((s) => {
                const isActive = currentStep === s.step;
                const isDone = currentStep > s.step;
                return (
                  <div
                    key={s.step}
                    onClick={() => {
                      if (s.step < currentStep) moveToStep(s.step);
                    }}
                    style={{
                      cursor: s.step < currentStep ? 'pointer' : 'default',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: '6px',
                    }}
                  >
                    <div
                      style={{
                        height: '4px',
                        borderRadius: '2px',
                        background: isActive ? '#537517' : isDone ? '#3E5811' : '#E8E3DA',
                        transition: 'background 0.3s ease',
                      }}
                    />
                    <div style={{ fontSize: '0.75rem', fontWeight: isActive ? 700 : 500, color: isActive ? '#1B221B' : '#737E72' }}>
                      {s.title}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* Main Content Layout */}
        {currentStep < 5 ? (
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'minmax(0, 1fr) minmax(300px, 360px)',
              gap: '36px',
              alignItems: 'start',
            }}
            className="booking-split-container"
          >
            {/* Left Column: Stage Specific Content */}
            <div style={{ minWidth: 0 }}>
              <AnimatePresence mode="wait" custom={stepDirection}>
                {/* STAGE 1: Date & Time Slot */}
                {currentStep === 1 && (
                  <motion.div
                    key="step-1"
                    custom={stepDirection}
                    variants={bookingStepVariants}
                    initial="enter"
                    animate="center"
                    exit="exit"
                    transition={{ type: 'spring', stiffness: 300, damping: 32 }}
                  >
                    <div style={{ marginBottom: '24px' }}>
                      <h2 style={{ fontFamily: "'Playfair Display', Georgia, serif", fontSize: '1.75rem', fontWeight: 700, color: '#1B221B', margin: '0 0 8px 0' }}>
                        Select Date & Schedule
                      </h2>
                      <p style={{ color: '#737E72', fontSize: '0.9375rem', margin: 0 }}>
                        Choose your celebration date from the live availability calendar below, then pick your desired time slot.
                      </p>
                    </div>

                    {/* Calendar */}
                    <div style={{ marginBottom: '32px' }}>
                      <PublicBookingCalendar
                        selectedDate={selectedDate}
                        onDateSelect={(d) => {
                          setSelectedDate(d);
                          toast.success(`Selected date: ${d}`);
                        }}
                      />
                    </div>

                    {/* Time Slot Selector */}
                    <div
                      style={{
                        background: '#FFFFFF',
                        borderRadius: '20px',
                        padding: '24px',
                        border: '1px solid #E8E3DA',
                        boxShadow: '0 4px 16px rgba(27, 34, 27, 0.04)',
                        marginBottom: '32px',
                      }}
                    >
                      <SlotSelectorGrid
                        selectedSlot={selectedSlot}
                        onSlotChange={(s) => setSelectedSlot(s)}
                        eventType={eventType}
                      />
                    </div>

                    {/* Navigation CTA */}
                    <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
                      <button
                        type="button"
                        onClick={() => {
                          if (!selectedDate) {
                            toast.error('Please pick an available date first');
                            return;
                          }
                          moveToStep(2);
                          window.scrollTo({ top: 0, behavior: 'smooth' });
                        }}
                        style={{
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: '10px',
                          padding: '14px 28px',
                          background: selectedDate ? '#537517' : '#C5CEB8',
                          color: '#FFFFFF',
                          borderRadius: '12px',
                          fontWeight: 600,
                          fontSize: '0.9375rem',
                          border: 'none',
                          cursor: selectedDate ? 'pointer' : 'not-allowed',
                          boxShadow: selectedDate ? '0 4px 14px rgba(83, 117, 23, 0.25)' : 'none',
                          transition: 'all 0.2s ease',
                        }}
                      >
                        <span>Continue to Package Selection</span>
                        <ArrowRight size={16} />
                      </button>
                    </div>
                  </motion.div>
                )}

﻿                {/* STAGE 2: Package Selection */}
                {currentStep === 2 && (
                  <motion.div
                    key="step-2"
                    custom={stepDirection}
                    variants={bookingStepVariants}
                    initial="enter"
                    animate="center"
                    exit="exit"
                    transition={{ type: 'spring', stiffness: 300, damping: 32 }}
                  >
                    <div style={{ marginBottom: '24px' }}>
                      <h2 style={{ fontFamily: "'Playfair Display', Georgia, serif", fontSize: '1.75rem', fontWeight: 700, color: '#1B221B', margin: '0 0 8px 0' }}>
                        Choose Your Venue Plan
                      </h2>
                      <p style={{ color: '#737E72', fontSize: '0.9375rem', margin: 0 }}>
                        Select one of our curated plans or choose the Standard Hall option.
                      </p>
                    </div>

                    <div role="radiogroup" aria-label="Venue package" style={{ display: 'flex', flexDirection: 'column', gap: '20px', marginBottom: '32px' }}>
                      {/* Standard Hall Option */}
                      <button
                        type="button"
                        role="radio"
                        aria-checked={selectedPackageId === null}
                        tabIndex={selectedPackageId === null ? 0 : -1}
                        className="booking-package-option"
                        onClick={() => setSelectedPackageId(null)}
                        onKeyDown={handlePackageOptionKeyDown}
                        style={{
                          background: selectedPackageId === null ? '#EDF6DE' : '#FFFFFF',
                          border: selectedPackageId === null ? '2px solid #537517' : '1px solid #E8E3DA',
                          borderRadius: '16px',
                          padding: '24px',
                          cursor: 'pointer',
                          transition: 'all 0.2s ease',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          gap: '16px',
                          width: '100%',
                          color: 'inherit',
                          font: 'inherit',
                          textAlign: 'left',
                        }}
                      >
                        <div style={{ display: 'flex', alignItems: 'center', gap: '16px' }}>
                          <div
                            style={{
                              width: '40px',
                              height: '40px',
                              borderRadius: '10px',
                              background: '#FFFFFF',
                              color: '#537517',
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'center',
                              border: '1px solid #DFCAAB',
                            }}
                          >
                            <Building size={20} />
                          </div>
                          <div>
                            <div style={{ fontWeight: 700, fontSize: '1.125rem', color: '#1B221B', marginBottom: '2px' }}>
                              Standard Hall Reservation (Hall Only)
                            </div>
                            <div style={{ fontSize: '0.875rem', color: '#737E72' }}>
                              Full auditorium, dining banquet access, stage, and primary utilities.
                            </div>
                          </div>
                        </div>

                        <div style={{ textAlign: 'right', flexShrink: 0 }}>
                          <div style={{ fontWeight: 700, fontSize: '1.25rem', color: '#1B221B' }}>
                            ₹30,000
                          </div>
                          <div style={{ fontSize: '0.75rem', color: '#537517', fontWeight: 600 }}>
                            Base Hall Rate
                          </div>
                        </div>
                      </button>

                      {/* Dynamic Packages */}
                      {packages.map((pkg) => {
                        const isSelected = selectedPackageId === pkg.id;
                        return (
                          <button
                            key={pkg.id}
                            type="button"
                            role="radio"
                            aria-checked={isSelected}
                            tabIndex={isSelected ? 0 : -1}
                            className="booking-package-option"
                            onClick={() => { if (pkg.id) setSelectedPackageId(pkg.id); }}
                            onKeyDown={handlePackageOptionKeyDown}
                            style={{
                              background: isSelected ? '#EDF6DE' : '#FFFFFF',
                              border: isSelected ? '2px solid #537517' : '1px solid #E8E3DA',
                              borderRadius: '16px',
                              padding: '24px',
                              cursor: 'pointer',
                              transition: 'all 0.2s ease',
                              width: '100%',
                              color: 'inherit',
                              font: 'inherit',
                              textAlign: 'left',
                            }}
                          >
                            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: '12px' }}>
                              <div>
                                <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '4px' }}>
                                  <span style={{ fontFamily: "'Playfair Display', Georgia, serif", fontWeight: 700, fontSize: '1.25rem', color: '#1B221B' }}>
                                    {pkg.name}
                                  </span>
                                  {isSelected && (
                                    <span style={{ background: '#537517', color: '#FFFFFF', padding: '2px 8px', borderRadius: '999px', fontSize: '0.6875rem', fontWeight: 600 }}>
                                      Selected
                                    </span>
                                  )}
                                </div>
                                <p style={{ color: '#737E72', fontSize: '0.875rem', margin: 0 }}>
                                  {pkg.description}
                                </p>
                              </div>

                              <div style={{ textAlign: 'right', flexShrink: 0 }}>
                                <div style={{ fontWeight: 700, fontSize: '1.35rem', color: '#1B221B' }}>
                                  ₹{pkg.price && pkg.price > 0 ? Number(pkg.price).toLocaleString('en-IN') : 'Custom'}
                                </div>
                              </div>
                            </div>

                            {/* Features Preview */}
                            {pkg.features && (
                              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px', marginTop: '16px' }}>
                                {pkg.features.slice(0, 4).map((f: string, fIdx: number) => (
                                  <div
                                    key={fIdx}
                                    style={{
                                      display: 'inline-flex',
                                      alignItems: 'center',
                                      gap: '6px',
                                      fontSize: '0.75rem',
                                      background: '#FFFFFF',
                                      padding: '4px 10px',
                                      borderRadius: '6px',
                                      color: '#485247',
                                      border: '1px solid #E8E3DA',
                                    }}
                                  >
                                    <Check size={12} style={{ color: '#537517' }} />
                                    <span>{f}</span>
                                  </div>
                                ))}
                              </div>
                            )}
                          </button>
                        );
                      })}
                    </div>

                    <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                      <button
                        type="button"
                        onClick={() => moveToStep(1)}
                        style={{
                          padding: '14px 24px',
                          background: 'transparent',
                          border: '1px solid #DFCAAB',
                          borderRadius: '12px',
                          fontWeight: 600,
                          fontSize: '0.9375rem',
                          color: '#485247',
                          cursor: 'pointer',
                        }}
                      >
                        Back
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          moveToStep(3);
                          window.scrollTo({ top: 0, behavior: 'smooth' });
                        }}
                        style={{
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: '10px',
                          padding: '14px 28px',
                          background: '#537517',
                          color: '#FFFFFF',
                          borderRadius: '12px',
                          fontWeight: 600,
                          fontSize: '0.9375rem',
                          border: 'none',
                          cursor: 'pointer',
                        }}
                      >
                        <span>Continue to Event Details</span>
                        <ArrowRight size={16} />
                      </button>
                    </div>
                  </motion.div>
                )}

                {/* STAGE 3: Event Details & Inclusions */}
                {currentStep === 3 && (
                  <motion.div
                    key="step-3"
                    custom={stepDirection}
                    variants={bookingStepVariants}
                    initial="enter"
                    animate="center"
                    exit="exit"
                    transition={{ type: 'spring', stiffness: 300, damping: 32 }}
                  >
                    <div style={{ marginBottom: '24px' }}>
                      <h2 style={{ fontFamily: "'Playfair Display', Georgia, serif", fontSize: '1.75rem', fontWeight: 700, color: '#1B221B', margin: '0 0 8px 0' }}>
                        Event Scope & Transparent Ledger
                      </h2>
                      <p style={{ color: '#737E72', fontSize: '0.9375rem', margin: 0 }}>
                        Tell us about your occasion. All mandatory services are transparently detailed below.
                      </p>
                    </div>

                    <div
                      style={{
                        background: '#FFFFFF',
                        borderRadius: '20px',
                        padding: '28px',
                        border: '1px solid #E8E3DA',
                        boxShadow: '0 4px 16px rgba(27, 34, 27, 0.04)',
                        marginBottom: '32px',
                      }}
                    >
                      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: '20px', marginBottom: '24px' }}>
                        {/* Event Type */}
                        <div>
                          <label htmlFor="booking-event-type" style={{ display: 'block', fontSize: '0.875rem', fontWeight: 600, color: '#1B221B', marginBottom: '8px' }}>
                            Event Type
                          </label>
                          <select
                            id="booking-event-type"
                            value={eventType}
                            onChange={(e) => setEventType(e.target.value)}
                            style={{
                              width: '100%',
                              padding: '12px 14px',
                              borderRadius: '10px',
                              border: '1px solid #DFCAAB',
                              background: '#FFFFFF',
                              color: '#1B221B',
                              fontSize: '0.9375rem',
                              fontFamily: 'inherit',
                            }}
                          >
                            <option value="normal">Wedding / Reception</option>
                            <option value="birthday">Birthday Party (Qualifies for Short Duration)</option>
                            <option value="get_together">Get-Together (Qualifies for Short Duration)</option>
                            <option value="meeting">Business Meeting / Conference</option>
                            <option value="awareness_class">Seminar / Awareness Class</option>
                            <option value="other">Other Gathering</option>
                          </select>
                        </div>

                        {/* Guest Count */}
                        <div>
                          <label htmlFor="booking-guest-count" style={{ display: 'block', fontSize: '0.875rem', fontWeight: 600, color: '#1B221B', marginBottom: '8px' }}>
                            Estimated Guest Count
                          </label>
                          <input
                            id="booking-guest-count"
                            type="number"
                            min="1"
                            max="1500"
                            step="1"
                            value={guestCount}
                            onChange={(e) => setGuestCount(e.target.value)}
                            style={{
                              width: '100%',
                              padding: '12px 14px',
                              borderRadius: '10px',
                              border: '1px solid #DFCAAB',
                              background: '#FFFFFF',
                              color: '#1B221B',
                              fontSize: '0.9375rem',
                              fontFamily: 'inherit',
                            }}
                          />
                        </div>
                      </div>

                      {/* Special Requests */}
                      <div style={{ marginBottom: '24px' }}>
                        <label htmlFor="booking-special-requests" style={{ display: 'block', fontSize: '0.875rem', fontWeight: 600, color: '#1B221B', marginBottom: '8px' }}>
                          Special Notes or Requests <span style={{ color: '#737E72', fontWeight: 400 }}>(Optional)</span>
                        </label>
                        <textarea
                          id="booking-special-requests"
                          rows={3}
                          maxLength={1000}
                          value={specialRequests}
                          onChange={(e) => setSpecialRequests(e.target.value)}
                          placeholder="e.g. Preferred caterer, stage setup timings, or valet requirements..."
                          style={{
                            width: '100%',
                            padding: '12px 14px',
                            borderRadius: '10px',
                            border: '1px solid #E8E3DA',
                            background: '#FFFFFF',
                            color: '#1B221B',
                            fontSize: '0.9375rem',
                            fontFamily: 'inherit',
                            resize: 'vertical',
                          }}
                        />
                      </div>

                      {/* Inclusions & Policies Box */}
                      <div
                        style={{
                          background: '#FAF8F5',
                          borderRadius: '16px',
                          padding: '20px',
                          border: '1px solid #DFCAAB',
                        }}
                      >
                        <div style={{ fontSize: '0.875rem', fontWeight: 700, color: '#1B221B', marginBottom: '14px', display: 'flex', alignItems: 'center', gap: '8px' }}>
                          <ShieldCheck size={18} style={{ color: '#537517' }} />
                          <span>Venue Policies & Included Services</span>
                        </div>

                        {/* Mandatory Floor Cleaning */}
                        <div style={{ display: 'flex', alignItems: 'flex-start', gap: '12px', marginBottom: '12px' }}>
                          <div style={{ width: '22px', height: '22px', borderRadius: '50%', background: '#EDF6DE', color: '#537517', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0, marginTop: '2px' }}>
                            <Check size={14} strokeWidth={3} />
                          </div>
                          <div>
                            <span style={{ fontWeight: 600, color: '#1B221B', fontSize: '0.875rem' }}>
                              Mandatory Floor Cleaning Service (₹3,000)
                            </span>
                            <p style={{ margin: '2px 0 0 0', fontSize: '0.8125rem', color: '#737E72' }}>
                              Ensures thorough sanitation, industrial floor buffing, and complete trash disposal before and after your event. Itemized in all reservations.
                            </p>
                          </div>
                        </div>

                        {/* Zero-Plastic Policy */}
                        <div style={{ display: 'flex', alignItems: 'flex-start', gap: '12px', marginBottom: '12px' }}>
                          <div style={{ width: '22px', height: '22px', borderRadius: '50%', background: '#EDF6DE', color: '#537517', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0, marginTop: '2px' }}>
                            <Leaf size={14} />
                          </div>
                          <div>
                            <span style={{ fontWeight: 600, color: '#1B221B', fontSize: '0.875rem' }}>
                              Zero-Plastic Eco Policy
                            </span>
                            <p style={{ margin: '2px 0 0 0', fontSize: '0.8125rem', color: '#737E72' }}>
                              Single-use plastics are prohibited. Purified water points are accessible throughout the venue.
                            </p>
                          </div>
                        </div>

                        {/* Sustainable Plate Rentals */}
                        <div style={{ display: 'flex', alignItems: 'flex-start', gap: '12px' }}>
                          <div style={{ width: '22px', height: '22px', borderRadius: '50%', background: '#FAF4EB', color: '#B88B52', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0, marginTop: '2px' }}>
                            <Utensils size={14} />
                          </div>
                          <div>
                            <span style={{ fontWeight: 600, color: '#1B221B', fontSize: '0.875rem' }}>
                              Optional Sustainable Plate Rentals
                            </span>
                            <p style={{ margin: '2px 0 0 0', fontSize: '0.8125rem', color: '#737E72' }}>
                              Large Dining Plates (₹3.50/plate) and Small Dessert Plates (₹2.50/plate) can be settled directly on event day if needed.
                            </p>
                          </div>
                        </div>
                      </div>
                    </div>

                    <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                      <button
                        type="button"
                        onClick={() => moveToStep(2)}
                        style={{
                          padding: '14px 24px',
                          background: 'transparent',
                          border: '1px solid #DFCAAB',
                          borderRadius: '12px',
                          fontWeight: 600,
                          fontSize: '0.9375rem',
                          color: '#485247',
                          cursor: 'pointer',
                        }}
                      >
                        Back
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          const guests = Number(guestCount);
                          if (!Number.isInteger(guests) || guests < 1 || guests > 1500) {
                            toast.error('Guest count must be a whole number from 1 to 1,500');
                            return;
                          }
                          if (specialRequests.length > 1000) {
                            toast.error('Special requests must be 1,000 characters or fewer');
                            return;
                          }
                          moveToStep(4);
                          window.scrollTo({ top: 0, behavior: 'smooth' });
                        }}
                        style={{
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: '10px',
                          padding: '14px 28px',
                          background: '#537517',
                          color: '#FFFFFF',
                          borderRadius: '12px',
                          fontWeight: 600,
                          fontSize: '0.9375rem',
                          border: 'none',
                          cursor: 'pointer',
                        }}
                      >
                        <span>Continue to Contact & Confirm</span>
                        <ArrowRight size={16} />
                      </button>
                    </div>
                  </motion.div>
                )}

﻿                {/* STAGE 4: Client Contact & Agreement */}
                {currentStep === 4 && (
                  <motion.div
                    key="step-4"
                    custom={stepDirection}
                    variants={bookingStepVariants}
                    initial="enter"
                    animate="center"
                    exit="exit"
                    transition={{ type: 'spring', stiffness: 300, damping: 32 }}
                  >
                    <div style={{ marginBottom: '24px' }}>
                      <h2 style={{ fontFamily: "'Playfair Display', Georgia, serif", fontSize: '1.75rem', fontWeight: 700, color: '#1B221B', margin: '0 0 8px 0' }}>
                        Client Information & Agreement
                      </h2>
                      <p style={{ color: '#737E72', fontSize: '0.9375rem', margin: 0 }}>
                        Provide your primary contact number. We will prepare your Digital Booking Pass instantly.
                      </p>
                    </div>

                    <form onSubmit={handleConfirmReservation}>
                      <div
                        style={{
                          background: '#FFFFFF',
                          borderRadius: '20px',
                          padding: '28px',
                          border: '1px solid #E8E3DA',
                          boxShadow: '0 4px 16px rgba(27, 34, 27, 0.04)',
                          marginBottom: '32px',
                        }}
                      >
                        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: '20px', marginBottom: '20px' }}>
                          {/* Full Name */}
                          <div>
                            <label htmlFor="booking-full-name" style={{ display: 'block', fontSize: '0.875rem', fontWeight: 600, color: '#1B221B', marginBottom: '8px' }}>
                              Full Name *
                            </label>
                            <div style={{ position: 'relative' }}>
                              <input
                              id="booking-full-name"
                              maxLength={100}
                                type="text"
                                required
                                placeholder="Your full name"
                                value={fullName}
                                onChange={(e) => setFullName(e.target.value)}
                                style={{
                                  width: '100%',
                                  padding: '12px 14px 12px 40px',
                                  borderRadius: '10px',
                                  border: '1px solid #DFCAAB',
                                  background: '#FFFFFF',
                                  color: '#1B221B',
                                  fontSize: '0.9375rem',
                                  fontFamily: 'inherit',
                                }}
                              />
                              <User size={18} style={{ position: 'absolute', left: '12px', top: '50%', transform: 'translateY(-50%)', color: '#737E72' }} />
                            </div>
                          </div>

                          {/* Mobile */}
                          <div>
                            <label htmlFor="booking-mobile" style={{ display: 'block', fontSize: '0.875rem', fontWeight: 600, color: '#1B221B', marginBottom: '8px' }}>
                              Mobile Number (10-digit Indian number) *
                            </label>
                            <div style={{ position: 'relative' }}>
                              <input
                                id="booking-mobile"
                                type="tel"
                                inputMode="numeric"
                                maxLength={10}
                                pattern="[6-9][0-9]{9}"
                                title="Enter a 10-digit Indian mobile number starting with 6–9"
                                required
                                placeholder="9876543210"
                                value={mobile}
                                onChange={handleMobileChange}
                                aria-invalid={mobile.length === 10 && !isValidBookingMobile(mobile)}
                                style={{
                                  width: '100%',
                                  padding: '12px 14px 12px 40px',
                                  borderRadius: '10px',
                                  border: '1px solid #DFCAAB',
                                  background: '#FFFFFF',
                                  color: '#1B221B',
                                  fontSize: '0.9375rem',
                                  fontFamily: 'inherit',
                                }}
                              />
                              <Phone size={18} style={{ position: 'absolute', left: '12px', top: '50%', transform: 'translateY(-50%)', color: '#737E72' }} />
                            </div>
                            {mobile.length === 10 && !isValidBookingMobile(mobile) && (
                              <small role="alert" style={{ display: 'block', marginTop: '6px', color: '#b42318', fontSize: '0.75rem' }}>
                                Enter a valid Indian mobile number starting with 6–9.
                              </small>
                            )}
                          </div>
                        </div>

                        {/* Email */}
                        <div style={{ marginBottom: '24px' }}>
                          <label htmlFor="booking-email" style={{ display: 'block', fontSize: '0.875rem', fontWeight: 600, color: '#1B221B', marginBottom: '8px' }}>
                            Email Address <span style={{ color: '#737E72', fontWeight: 400 }}>(Optional for receipt)</span>
                          </label>
                          <div style={{ position: 'relative' }}>
                            <input
                              id="booking-email"
                              type="email"
                              maxLength={254}
                              placeholder="you@domain.com"
                              value={email}
                              onChange={(e) => setEmail(e.target.value)}
                              style={{
                                width: '100%',
                                padding: '12px 14px 12px 40px',
                                borderRadius: '10px',
                                border: '1px solid #DFCAAB',
                                background: '#FFFFFF',
                                color: '#1B221B',
                                fontSize: '0.9375rem',
                                fontFamily: 'inherit',
                              }}
                            />
                            <Mail size={18} style={{ position: 'absolute', left: '12px', top: '50%', transform: 'translateY(-50%)', color: '#737E72' }} />
                          </div>
                        </div>

                        {/* Terms & Conditions Acceptance */}
                        <div
                          style={{
                            padding: '16px',
                            background: '#FAF8F5',
                            borderRadius: '12px',
                            border: '1px solid #E8E3DA',
                            display: 'flex',
                            alignItems: 'flex-start',
                            gap: '12px',
                          }}
                        >
                          <input
                            type="checkbox"
                            id="termsCheck"
                            checked={termsAccepted}
                            onChange={(e) => setTermsAccepted(e.target.checked)}
                            style={{ width: '18px', height: '18px', accentColor: '#537517', marginTop: '2px', cursor: 'pointer' }}
                          />
                          <label htmlFor="termsCheck" style={{ fontSize: '0.8125rem', color: '#485247', lineHeight: 1.5, cursor: 'pointer' }}>
                            I agree to the <a href="/terms-and-conditions" target="_blank" rel="noreferrer" style={{ color: '#537517', textDecoration: 'underline' }}>Dream Avenue Event Hall policies and terms</a>, including the zero single-use plastic policy, no drinks inside the main auditorium, and complete payment settlement prior to the event date.
                          </label>
                        </div>
                      </div>

                      <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                        <button
                          type="button"
                          onClick={() => moveToStep(3)}
                          style={{
                            padding: '14px 24px',
                            background: 'transparent',
                            border: '1px solid #DFCAAB',
                            borderRadius: '12px',
                            fontWeight: 600,
                            fontSize: '0.9375rem',
                            color: '#485247',
                            cursor: 'pointer',
                          }}
                        >
                          Back
                        </button>

                        <button
                          type="submit"
                          disabled={isSubmitting || !termsAccepted || !isValidBookingMobile(mobile)}
                          style={{
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: '10px',
                            padding: '14px 32px',
                          background: (termsAccepted && isValidBookingMobile(mobile) && !isSubmitting) ? '#537517' : '#C5CEB8',
                            color: '#FFFFFF',
                            borderRadius: '12px',
                            fontWeight: 700,
                            fontSize: '1rem',
                            border: 'none',
                          cursor: (termsAccepted && isValidBookingMobile(mobile) && !isSubmitting) ? 'pointer' : 'not-allowed',
                          boxShadow: (termsAccepted && isValidBookingMobile(mobile)) ? '0 6px 20px rgba(83, 117, 23, 0.3)' : 'none',
                          }}
                        >
                          {isSubmitting ? (
                            <span>Securing Request...</span>
                          ) : (
                            <>
                              <span>Confirm Reservation Request</span>
                              <Check size={18} strokeWidth={2.5} />
                            </>
                          )}
                        </button>
                      </div>
                    </form>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>

            {/* Right Column: Sticky Live Folio Breakdown */}
            <div className={`booking-folio ${isFolioOpen ? 'is-open' : ''}`} style={{ position: 'sticky', top: '100px' }}>
              <button type="button" className="booking-folio__toggle" onClick={() => setIsFolioOpen((value) => !value)} aria-expanded={isFolioOpen}>
                <span>Stage {currentStep} · Estimated total</span>
                <strong>₹<RollingNumber value={priceLedger.total} /> {isFolioOpen ? '−' : '+'}</strong>
              </button>
              <div
                style={{
                  background: '#FFFFFF',
                  borderRadius: '20px',
                  border: '1px solid #DFCAAB',
                  boxShadow: '0 8px 24px rgba(27, 34, 27, 0.06)',
                  padding: '24px',
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '16px', borderBottom: '1px solid #F0EBE2', paddingBottom: '12px' }}>
                  <div style={{ fontFamily: "'Playfair Display', Georgia, serif", fontWeight: 700, fontSize: '1.2rem', color: '#1B221B' }}>
                    Reservation Folio
                  </div>
                  <div style={{ background: '#EDF6DE', color: '#537517', padding: '3px 8px', borderRadius: '6px', fontSize: '0.6875rem', fontWeight: 700, textTransform: 'uppercase' }}>
                    Live Ledger
                  </div>
                </div>

                {/* Selected Date & Slot */}
                <div style={{ display: 'flex', flexDirection: 'column', gap: '10px', marginBottom: '16px' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '10px', fontSize: '0.875rem' }}>
                    <CalendarIcon size={16} style={{ color: '#537517', flexShrink: 0 }} />
                    <span style={{ color: '#1B221B', fontWeight: 600 }}>
                      {selectedDate || 'Select a date in Step 1'}
                    </span>
                  </div>

                  <div style={{ display: 'flex', alignItems: 'center', gap: '10px', fontSize: '0.875rem' }}>
                    <Clock size={16} style={{ color: '#B88B52', flexShrink: 0 }} />
                    <span style={{ color: '#485247' }}>
                      {activeSlotMeta.label} ({activeSlotMeta.time})
                    </span>
                  </div>

                  <div style={{ display: 'flex', alignItems: 'center', gap: '10px', fontSize: '0.875rem' }}>
                    <Building size={16} style={{ color: '#737E72', flexShrink: 0 }} />
                    <span style={{ color: '#485247' }}>
                      {priceLedger.label}
                    </span>
                  </div>
                </div>

                {/* Price Breakdown */}
                <div style={{ borderTop: '1px solid #F0EBE2', paddingTop: '16px', marginBottom: '16px' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.875rem', color: '#485247', marginBottom: '8px' }}>
                    <span>Base Venue Rental</span>
                    <span>₹{priceLedger.base.toLocaleString('en-IN')}</span>
                  </div>

                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.875rem', color: '#537517', fontWeight: 600, marginBottom: '8px' }}>
                    <span>Mandatory Floor Cleaning</span>
                    <span>₹{priceLedger.cleaning.toLocaleString('en-IN')}</span>
                  </div>

                  <div style={{ borderTop: '1px dashed #E8E3DA', paddingTop: '12px', marginTop: '12px', display: 'flex', justifyContent: 'space-between', alignItems: 'baseline' }}>
                    <span style={{ fontWeight: 700, color: '#1B221B', fontSize: '1rem' }}>
                      Estimated Total
                    </span>
                    <span style={{ fontFamily: "'Playfair Display', Georgia, serif", fontWeight: 700, color: '#1B221B', fontSize: '1.5rem' }}>
                      ₹<RollingNumber value={priceLedger.total} />
                    </span>
                  </div>
                </div>

                <div style={{ fontSize: '0.75rem', color: '#737E72', lineHeight: 1.5 }}>
                  * Final dates and timing are subject to deposit confirmation. No hidden charges.
                </div>
              </div>
            </div>
          </div>
        ) : (
          /* STAGE 5: Digital Booking Pass */
          <motion.div
            key="step-5"
            initial={{ opacity: 0, scale: 0.94, y: 12 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            transition={{ type: 'spring', stiffness: 260, damping: 26 }}
            style={{ maxWidth: '680px', margin: '0 auto' }}
          >
            {bookingConfirmation && (
              <div>
                {/* Perforated Ticket Card */}
                <div
                  style={{
                    background: '#FFFFFF',
                    borderRadius: '24px',
                    border: '1px solid #DFCAAB',
                    boxShadow: '0 24px 64px -12px rgba(27, 34, 27, 0.12)',
                    overflow: 'hidden',
                    position: 'relative',
                    marginBottom: '24px',
                  }}
                >
                  {/* Ticket Top Banner */}
                  <div
                    style={{
                      background: 'linear-gradient(135deg, #1B221B 0%, #2A382A 100%)',
                      color: '#FAF8F5',
                      padding: '28px 32px',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      flexWrap: 'wrap',
                      gap: '16px',
                    }}
                  >
                    <div>
                      <div style={{ fontSize: '0.6875rem', letterSpacing: '2px', textTransform: 'uppercase', color: '#DFCAAB', fontWeight: 600, marginBottom: '4px' }}>
                        Digital Booking Pass
                      </div>
                      <div style={{ fontFamily: "'Playfair Display', Georgia, serif", fontSize: '1.5rem', fontWeight: 700 }}>
                        Dream Avenue Event Hall
                      </div>
                    </div>

                    <div style={{ textAlign: 'right' }}>
                      <div style={{ fontSize: '0.6875rem', color: '#DFCAAB', textTransform: 'uppercase', letterSpacing: '1px' }}>
                        Booking Reference
                      </div>
                      <div style={{ fontSize: '1.125rem', fontWeight: 700, color: '#FAF8F5', letterSpacing: '1px' }}>
                        {bookingConfirmation.reference}
                      </div>
                    </div>
                  </div>

                  {/* Ticket Body */}
                  <div style={{ padding: '32px' }}>
                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '20px', marginBottom: '24px' }}>
                      <div>
                        <div style={{ fontSize: '0.75rem', color: '#737E72', textTransform: 'uppercase', letterSpacing: '0.5px', marginBottom: '2px' }}>
                          Primary Host
                        </div>
                        <div style={{ fontWeight: 600, fontSize: '1.0625rem', color: '#1B221B' }}>
                          {bookingConfirmation.fullName}
                        </div>
                        <div style={{ fontSize: '0.875rem', color: '#737E72' }}>
                          +91 {bookingConfirmation.mobile}
                        </div>
                      </div>

                      <div>
                        <div style={{ fontSize: '0.75rem', color: '#737E72', textTransform: 'uppercase', letterSpacing: '0.5px', marginBottom: '2px' }}>
                          Event Date & Schedule
                        </div>
                        <div style={{ fontWeight: 600, fontSize: '1.0625rem', color: '#1B221B' }}>
                          {bookingConfirmation.date}
                        </div>
                        <div style={{ fontSize: '0.875rem', color: '#537517', fontWeight: 600 }}>
                          {bookingConfirmation.slotLabel} ({bookingConfirmation.slotTime})
                        </div>
                      </div>

                      <div>
                        <div style={{ fontSize: '0.75rem', color: '#737E72', textTransform: 'uppercase', letterSpacing: '0.5px', marginBottom: '2px' }}>
                          Reserved Plan
                        </div>
                        <div style={{ fontWeight: 600, fontSize: '1rem', color: '#1B221B' }}>
                          {bookingConfirmation.packageName}
                        </div>
                        <div style={{ fontSize: '0.8125rem', color: '#737E72' }}>
                          Est. Guests: {bookingConfirmation.guestCount}
                        </div>
                      </div>

                      <div>
                        <div style={{ fontSize: '0.75rem', color: '#737E72', textTransform: 'uppercase', letterSpacing: '0.5px', marginBottom: '2px' }}>
                          Status
                        </div>
                        <div style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', background: '#EDF6DE', color: '#3E5811', padding: '4px 10px', borderRadius: '6px', fontSize: '0.8125rem', fontWeight: 700 }}>
                          <Check size={14} />
                          <span>Request Received</span>
                        </div>
                      </div>
                    </div>

                    {/* Perforated Separator */}
                    <div style={{ position: 'relative', borderBottom: '2px dashed #E8E3DA', margin: '24px -32px', paddingBottom: '0' }} />

                    {/* Financial Summary */}
                    <div style={{ paddingTop: '8px' }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.875rem', color: '#485247', marginBottom: '8px' }}>
                        <span>Base Rental Amount</span>
                        <span>₹{bookingConfirmation.basePrice.toLocaleString('en-IN')}</span>
                      </div>
                      <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.875rem', color: '#537517', fontWeight: 600, marginBottom: '12px' }}>
                        <span>Mandatory Floor Cleaning (Included)</span>
                        <span>₹{bookingConfirmation.cleaningFee.toLocaleString('en-IN')}</span>
                      </div>

                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', borderTop: '1px solid #F0EBE2', paddingTop: '12px' }}>
                        <span style={{ fontWeight: 700, fontSize: '1.0625rem', color: '#1B221B' }}>
                          Total Estimated Amount
                        </span>
                        <span style={{ fontFamily: "'Playfair Display', Georgia, serif", fontWeight: 700, fontSize: '1.75rem', color: '#1B221B' }}>
                          ₹{bookingConfirmation.totalPrice.toLocaleString('en-IN')}
                        </span>
                      </div>
                    </div>
                  </div>
                </div>

                {/* Instant Actions */}
                <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
                  {/* WhatsApp Connect */}
                  <a
                    href={whatsappUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      gap: '10px',
                      padding: '16px',
                      background: '#25D366',
                      color: '#FFFFFF',
                      borderRadius: '14px',
                      fontWeight: 700,
                      fontSize: '1.0625rem',
                      textDecoration: 'none',
                      boxShadow: '0 8px 24px rgba(37, 211, 102, 0.35)',
                      transition: 'transform 0.2s ease',
                    }}
                    onMouseEnter={(e) => (e.currentTarget.style.transform = 'translateY(-2px)')}
                    onMouseLeave={(e) => (e.currentTarget.style.transform = 'translateY(0)')}
                  >
                    <MessageCircle size={22} />
                    <span>Chat with Venue Concierge on WhatsApp</span>
                  </a>

                  {/* Print & Return Buttons */}
                  <div style={{ display: 'flex', gap: '12px' }}>
                    <button
                      type="button"
                      onClick={() => window.print()}
                      style={{
                        flex: '1',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        gap: '8px',
                        padding: '14px',
                        background: '#FFFFFF',
                        border: '1px solid #DFCAAB',
                        borderRadius: '12px',
                        color: '#1B221B',
                        fontWeight: 600,
                        fontSize: '0.9375rem',
                        cursor: 'pointer',
                      }}
                    >
                      <Printer size={18} />
                      <span>Print Pass</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => navigate('/')}
                      style={{
                        flex: '1',
                        padding: '14px',
                        background: '#FAF4EB',
                        border: '1px solid #DFCAAB',
                        borderRadius: '12px',
                        color: '#B88B52',
                        fontWeight: 600,
                        fontSize: '0.9375rem',
                        cursor: 'pointer',
                      }}
                    >
                      Return to Website
                    </button>
                  </div>
                </div>
              </div>
            )}
          </motion.div>
        )}

        {/* Booking Concierge Support Strip */}
        <div
          style={{
            background: '#FFFFFF',
            borderRadius: '20px',
            border: '1px solid #E8E3DA',
            padding: '28px 32px',
            boxShadow: '0 8px 24px rgba(27, 34, 27, 0.04)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: '20px',
            marginTop: '48px',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '16px' }}>
            <div
              style={{
                width: '46px',
                height: '46px',
                borderRadius: '12px',
                background: '#EDF6DE',
                color: '#537517',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                flexShrink: 0,
              }}
            >
              <Phone size={22} />
            </div>
            <div>
              <div style={{ fontWeight: 700, color: '#1B221B', fontSize: '1.05rem', fontFamily: "'Playfair Display', Georgia, serif" }}>
                Need Immediate Assistance With Your Reservation?
              </div>
              <div style={{ color: '#737E72', fontSize: '0.875rem', marginTop: '3px' }}>
                Our venue concierge desk is available 7 days a week for dates, slot advice, or food arrangements.
              </div>
            </div>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: '12px', flexWrap: 'wrap' }}>
            <a
              href={`tel:${CONTACT_INFO.phones.main}`}
              style={{
                padding: '10px 18px',
                borderRadius: '10px',
                background: '#FAF8F5',
                border: '1px solid #DFCAAB',
                color: '#1B221B',
                fontSize: '0.875rem',
                fontWeight: 600,
                textDecoration: 'none',
                display: 'inline-flex',
                alignItems: 'center',
                gap: '8px',
              }}
            >
              <Phone size={15} style={{ color: '#537517' }} />
              <span>Call {CONTACT_INFO.phones.main}</span>
            </a>

            <a
              href={CONTACT_INFO.links.whatsapp}
              target="_blank"
              rel="noopener noreferrer"
              style={{
                padding: '10px 18px',
                borderRadius: '10px',
                background: '#537517',
                color: '#FFFFFF',
                fontSize: '0.875rem',
                fontWeight: 600,
                textDecoration: 'none',
                display: 'inline-flex',
                alignItems: 'center',
                gap: '8px',
                boxShadow: '0 4px 12px rgba(83, 117, 23, 0.25)',
              }}
            >
              <MessageCircle size={15} />
              <span>WhatsApp Concierge</span>
            </a>
          </div>
        </div>
      </div>

      <Footer />
    </div>
  );
}
