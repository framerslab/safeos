/**
 * Help & FAQ Page
 *
 * Help documentation and frequently asked questions.
 *
 * @module app/help/page
 */

'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { ShortcutList } from '../../hooks/useKeyboardShortcuts';
import { NotAMedicalDevice } from '../../components/NotAMedicalDevice';
import { ContactLine } from '../../components/visitor/ContactLine';
import { GUIDES_PATH, GUIDE_PAGE } from '../../lib/guide-paths';

// =============================================================================
// Types
// =============================================================================

interface FAQItem {
  question: string;
  answer: string;
  category: string;
}

interface HelpSection {
  id: string;
  title: string;
  icon: React.ReactNode;
}

// =============================================================================
// Data
// =============================================================================

// Section icons as accessible SVGs
const sectionIcons: Record<string, React.ReactNode> = {
  'getting-started': (
    <svg className="w-5 h-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
      <path d="M4.5 16.5c-1.5 1.26-2 5-2 5s3.74-.5 5-2c.71-.84.7-2.13-.09-2.91a2.18 2.18 0 0 0-2.91-.09z" />
      <path d="m12 15-3-3a22 22 0 0 1 2-3.95A12.88 12.88 0 0 1 22 2c0 2.72-.78 7.5-6 11a22.35 22.35 0 0 1-4 2z" />
      <path d="M9 12H4s.55-3.03 2-4c1.62-1.08 5 0 5 0" />
      <path d="M12 15v5s3.03-.55 4-2c1.08-1.62 0-5 0-5" />
    </svg>
  ),
  'faq': (
    <svg className="w-5 h-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
      <circle cx="12" cy="12" r="10" />
      <path d="M9.09 9a3 3 0 0 1 5.83 1c0 2-3 3-3 3" />
      <line x1="12" y1="17" x2="12.01" y2="17" />
    </svg>
  ),
  'shortcuts': (
    <svg className="w-5 h-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
      <rect x="2" y="4" width="20" height="16" rx="2" ry="2" />
      <path d="M6 8h.001" />
      <path d="M10 8h.001" />
      <path d="M14 8h.001" />
      <path d="M18 8h.001" />
      <path d="M8 12h.001" />
      <path d="M12 12h.001" />
      <path d="M16 12h.001" />
      <path d="M7 16h10" />
    </svg>
  ),
  'troubleshooting': (
    <svg className="w-5 h-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
      <path d="M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.77-3.77a6 6 0 0 1-7.94 7.94l-6.91 6.91a2.12 2.12 0 0 1-3-3l6.91-6.91a6 6 0 0 1 7.94-7.94l-3.76 3.76z" />
    </svg>
  ),
  'contact': (
    <svg className="w-5 h-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
      <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" />
    </svg>
  ),
};

// Contact section icons
const contactIcons: Record<string, React.ReactNode> = {
  github: (
    <svg className="w-7 h-7" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
      <circle cx="12" cy="12" r="10" />
      <line x1="12" y1="8" x2="12" y2="12" />
      <line x1="12" y1="16" x2="12.01" y2="16" />
    </svg>
  ),
  email: (
    <svg className="w-7 h-7" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
      <path d="M4 4h16c1.1 0 2 .9 2 2v12c0 1.1-.9 2-2 2H4c-1.1 0-2-.9-2-2V6c0-1.1.9-2 2-2z" />
      <polyline points="22,6 12,13 2,6" />
    </svg>
  ),
  twitter: (
    <svg className="w-7 h-7" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
      <path d="M4 4l11.733 16h4.267l-11.733 -16z" />
      <path d="M4 20l6.768 -6.768m2.46 -2.46l6.772 -6.772" />
    </svg>
  ),
};

const faqs: FAQItem[] = [
  {
    category: 'general',
    question: 'What is SafeOS Guardian?',
    answer: 'SafeOS Guardian is a free monitoring tool for pets, babies, and elderly care. It uses your device\'s camera and microphone to watch for motion and sound and alerts you in real time. Frame builds SafeOS and pays for its development.',
  },
  {
    category: 'general',
    question: 'Is SafeOS free?',
    answer: 'Yes. SafeOS is free to use. Frame (Framers Lab, Inc.) pays for its development.',
  },
  {
    category: 'general',
    question: 'Can SafeOS replace professional care?',
    answer: 'No. SafeOS is a SUPPLEMENTARY tool only. It should never replace direct human care, professional care, or parental supervision. Always ensure proper care is provided.',
  },
  {
    category: 'privacy',
    question: 'What happens to my video data?',
    answer: 'Video is processed in your browser. The motion check keeps only the last three frames in memory. Frames that People, Wildlife or Lost and Found save stay in your browser\'s IndexedDB. If you connect a server you run yourself and choose a processing mode that uses it, the monitor sends frames to it.',
  },
  {
    category: 'privacy',
    question: 'How do I delete alerts and pictures?',
    answer: 'In History, Delete alert on a row deletes that alert with its picture, Select ticks several for one delete, and Clear history deletes the alerts older than a day or a week, or everything. Delete all alert pictures, above History\'s list and in Settings, Detection, deletes every alert picture and keeps the alerts\' words. An opened picture has its own Delete picture, and the People and Lost and Found galleries delete all their pictures in one press. Each delete asks first and cannot be undone. Settings, Data on this device clears everything, settings and setup too.',
  },
  {
    category: 'privacy',
    question: 'Do you store my data on servers?',
    answer: 'No. safeos.sh runs no server of ours. Settings, alerts and saved frames are kept in this browser\'s own storage. If you run the optional SafeOS server yourself, it stores what it receives on that server.',
  },
  {
    category: 'privacy',
    question: 'How does human review work?',
    answer: 'safeos.sh sends nothing to anyone for review. Human review is part of the optional SafeOS server, for the people who run that server. It does not blur faces or images.',
  },
  {
    category: 'technical',
    question: 'What browsers are supported?',
    answer: 'SafeOS works best in modern browsers like Chrome, Firefox, Safari, and Edge. The browser must support WebRTC and IndexedDB for full functionality.',
  },
  {
    category: 'technical',
    question: 'Why does it need camera/microphone access?',
    answer: 'Camera access is needed to monitor visual activity. Microphone access enables sound-level alerts. Setup asks for both together, as does Start watching on the dashboard of a device whose setup is not done. All processing happens in your browser.',
  },
  {
    category: 'technical',
    question: 'How does the AI work?',
    answer: 'On safeos.sh, the monitor compares frames and sound levels in your browser, and People and Wildlife run the COCO-SSD model in your browser. If you run the optional SafeOS server, it can also send frames to a local Ollama model, and to a cloud model you configure when the local one fails.',
  },
  {
    category: 'alerts',
    question: 'Why are my alerts getting louder?',
    answer: 'Unacknowledged alerts automatically escalate in volume over time, so an alert you have not answered is harder to miss. Acknowledge the alert to stop escalation.',
  },
  {
    category: 'alerts',
    question: 'Can I get alerts when away from my computer?',
    answer: 'Browser notifications work on this device while your browser/app is running. For true remote alerts (phone away from home), you’ll need an optional SafeOS monitoring server (API) plus an integration (webhooks today; SMS/Telegram require provider credentials).',
  },
  {
    category: 'alerts',
    question: 'Too many false alerts - what should I do?',
    answer: 'Lower the motion and audio sensitivity in Settings > Detection. A lower sensitivity raises the trigger threshold, so it takes more movement or a louder sound to set off an alert. You can also move the camera away from background movement.',
  },
];

const sections: HelpSection[] = [
  { id: 'getting-started', title: 'Getting Started', icon: sectionIcons['getting-started'] },
  { id: 'faq', title: 'FAQ', icon: sectionIcons['faq'] },
  { id: 'shortcuts', title: 'Keyboard Shortcuts', icon: sectionIcons['shortcuts'] },
  { id: 'troubleshooting', title: 'Troubleshooting', icon: sectionIcons['troubleshooting'] },
  { id: 'contact', title: 'Contact Support', icon: sectionIcons['contact'] },
];

// =============================================================================
// Component
// =============================================================================

export default function HelpPage() {
  const [activeSection, setActiveSection] = useState('getting-started');
  const [expandedFaq, setExpandedFaq] = useState<number | null>(null);
  const [faqCategory, setFaqCategory] = useState<string>('all');

  // An address that names an entry (/help/#camera, /help/#notifications) opens
  // Troubleshooting with that entry in view. Any other fragment (Skip to
  // content's #main-content) forgets the entry and leaves the section as it is.
  const [entry, setEntry] = useState<string | null>(null);
  useEffect(() => {
    const read = () => {
      const named = window.location.hash.slice(1);
      if (named === 'camera' || named === 'notifications') {
        setActiveSection('troubleshooting');
        setEntry(named);
      } else {
        setEntry(null);
      }
    };
    read();
    window.addEventListener('hashchange', read);
    return () => window.removeEventListener('hashchange', read);
  }, []);
  useEffect(() => {
    if (entry && activeSection === 'troubleshooting') document.getElementById(entry)?.scrollIntoView();
  }, [entry, activeSection]);

  const filteredFaqs = faqCategory === 'all' 
    ? faqs 
    : faqs.filter((f) => f.category === faqCategory);

  const categories = ['all', ...Array.from(new Set(faqs.map((f) => f.category)))];

  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-900 via-slate-800 to-slate-900">
      {/* Header */}
      <header className="p-4 sm:p-6 border-b border-slate-700/50">
        <div className="max-w-6xl mx-auto flex items-center justify-between">
          <div className="flex items-center gap-4">
            <h1 className="type-headline text-white">Help & FAQ</h1>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <div className="max-w-6xl mx-auto p-4 sm:p-6">
        <div className="flex flex-col md:flex-row gap-6">
          {/* Sidebar */}
          <nav className="md:w-56 flex-shrink-0">
            <ul className="space-y-1">
              {sections.map((section) => (
                <li key={section.id}>
                  <button
                    onClick={() => setActiveSection(section.id)}
                    className={`w-full flex items-center gap-3 px-4 py-3 rounded-lg transition-colors ${
                      activeSection === section.id
                        ? 'type-key bg-slate-700 text-white'
                        : 'type-key-rest text-slate-400 hover:text-white hover:bg-slate-800'
                    }`}
                  >
                    <span>{section.icon}</span>
                    <span>{section.title}</span>
                  </button>
                </li>
              ))}
            </ul>
          </nav>

          {/* Content */}
          <main className="flex-1">
            {activeSection === 'getting-started' && (
              <div className="space-y-6">
                <div className="bg-slate-800/50 rounded-xl border border-slate-700/50 p-6">
                  <h2 className="type-part text-white mb-4">Getting Started with SafeOS</h2>
                  <p className="type-body text-slate-100 mb-6">
                    Welcome to SafeOS Guardian! The home page&apos;s calls, such as Watch for your lost pet, and each use page&apos;s key open the dashboard with their way. On a new device its Start watching asks for the camera and the microphone, saves setup with the answer that fits the way, then starts it. <Link href="/setup/" className="text-emerald-100 underline">Setup</Link> takes you through the same in two steps, then its last key opens the dashboard, where Start watching starts the watch.
                  </p>

                  <div className="space-y-6">
                    {/* Step 1 */}
                    <div className="flex gap-4">
                      <div className="w-10 h-10 rounded-full bg-emerald-500/20 text-emerald-100 type-entry flex items-center justify-center flex-shrink-0">
                        1
                      </div>
                      <div>
                        <h3 className="type-entry text-white mb-1">Turn on the camera</h3>
                        <p className="type-body text-slate-100">
                          Setup&apos;s first step says what SafeOS does on this device. Press Turn on the camera, then allow the camera and microphone when your browser asks.
                        </p>
                      </div>
                    </div>

                    {/* Step 2 */}
                    <div className="flex gap-4">
                      <div className="w-10 h-10 rounded-full bg-emerald-500/20 text-emerald-100 type-entry flex items-center justify-center flex-shrink-0">
                        2
                      </div>
                      <div>
                        <h3 className="type-entry text-white mb-1">Say what it is watching</h3>
                        <p className="type-body text-slate-100">
                          Step 2 shows the live picture with a Motion bar and a Sound bar. Wave or clap to test it, then choose a pet, a baby, an elderly relative, an empty place or a lost pet.
                        </p>
                      </div>
                    </div>

                    {/* Step 3 */}
                    <div className="flex gap-4">
                      <div className="w-10 h-10 rounded-full bg-emerald-500/20 text-emerald-100 type-entry flex items-center justify-center flex-shrink-0">
                        3
                      </div>
                      <div>
                        <h3 className="type-entry text-white mb-1">Start watching</h3>
                        <p className="type-body text-slate-100">
                          Setup ends on one key, Open the dashboard, whatever page you came from. On the dashboard, the line above Start watching names the way it starts: the one the page you came from named, such as Lost and Found after the home page&apos;s Watch for your lost pet, and Lost and Found whenever A lost pet is chosen. Press Start watching. Wildlife and People wait for the detection model: on a device that has not saved it, Start watching opens that page, where you press Download detection model first, then Start watching on People and Start Monitoring on Wildlife. With no pet saved, Start watching opens the Lost and Found page: add your pet&apos;s photos and press Start Monitoring, then Start watching on the page it opens.
                        </p>
                      </div>
                    </div>
                  </div>
                </div>

                {/* Integrations CTA */}
                <Link
                  href="/help/integrations"
                  className="block bg-slate-800/50 rounded-xl border border-emerald-500/30 hover:border-emerald-500/60 p-6 transition-colors group"
                >
                  <div className="flex items-start gap-4">
                    <div className="w-12 h-12 rounded-lg bg-emerald-500/15 flex items-center justify-center flex-shrink-0">
                      <svg className="w-6 h-6 text-emerald-300" fill="none" stroke="currentColor" viewBox="0 0 24 24" strokeWidth="1.5">
                        <path strokeLinecap="round" strokeLinejoin="round" d="M13.5 21v-7.5a.75.75 0 01.75-.75h3a.75.75 0 01.75.75V21m-4.5 0H2.36m11.14 0H18m0 0h3.64m-1.39 0V9.349m-16.5 11.65V9.35m0 0a3.001 3.001 0 003.75-.615A2.993 2.993 0 009.75 9.75c.896 0 1.7-.393 2.25-1.016a2.993 2.993 0 002.25 1.016c.896 0 1.7-.393 2.25-1.016a3.001 3.001 0 003.75.614m-16.5 0a3.004 3.004 0 01-.621-4.72L4.318 3.44A1.5 1.5 0 015.378 3h13.243a1.5 1.5 0 011.06.44l1.19 1.189a3 3 0 01-.621 4.72m-13.5 8.65h3.75a.75.75 0 00.75-.75V13.5a.75.75 0 00-.75-.75H6.75a.75.75 0 00-.75.75v3.75c0 .415.336.75.75.75z" />
                      </svg>
                    </div>
                    <div className="flex-1 min-w-0">
                      <h3 className="type-entry text-white mb-1">Integrations &amp; setup guides</h3>
                      <p className="type-body text-slate-300">
                        Step-by-step walkthroughs for Resend email, Twilio SMS, Telegram, browser push, and Ollama.
                        Everything is optional — pick whichever channels you want.
                      </p>
                    </div>
                    <svg className="w-5 h-5 text-slate-500 group-hover:text-emerald-300 transition-colors flex-shrink-0 mt-2" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" />
                    </svg>
                  </div>
                </Link>

                {/* The guides: each on its own page */}
                <div className="bg-slate-800/50 rounded-xl border border-slate-700/50 p-6">
                  <h3 className="type-entry text-white mb-1">Step-by-step guides</h3>
                  <p className="type-body text-slate-300 mb-3">
                    Each guide has its own page, with what to press and what the app cannot do.
                  </p>
                  <ul className="type-body text-slate-100 space-y-1">
                    <li>
                      <Link href={GUIDE_PAGE.firstWatch} className="text-emerald-100 underline">Set up your first watch</Link>
                    </li>
                    <li>
                      <Link href={GUIDE_PAGE.lowCostPhone} className="text-emerald-100 underline">What an old or low-cost phone needs</Link>
                    </li>
                    <li>
                      <Link href={GUIDE_PAGE.severalPhones} className="text-emerald-100 underline">Several phones watching at once</Link>
                    </li>
                    <li>
                      <Link href={GUIDE_PAGE.fewerFalseAlerts} className="text-emerald-100 underline">Fewer false alerts</Link>
                    </li>
                    <li>
                      <Link href={GUIDES_PATH} className="text-emerald-100 underline">All guides</Link>
                    </li>
                  </ul>
                </div>

                <NotAMedicalDevice className="type-word text-slate-400" />
              </div>
            )}

            {activeSection === 'faq' && (
              <div className="bg-slate-800/50 rounded-xl border border-slate-700/50 overflow-hidden">
                <div className="p-4 border-b border-slate-700/50 flex items-center justify-between">
                  <h2 className="type-entry text-white">Frequently Asked Questions</h2>
                  <select
                    value={faqCategory}
                    onChange={(e) => setFaqCategory(e.target.value)}
                    className="px-3 py-1.5 bg-slate-700 border border-slate-600 rounded-lg type-body text-white"
                  >
                    {categories.map((cat) => (
                      <option key={cat} value={cat}>
                        {cat.charAt(0).toUpperCase() + cat.slice(1)}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="divide-y divide-slate-700/50">
                  {filteredFaqs.map((faq, index) => (
                    <div key={index}>
                      <button
                        onClick={() => setExpandedFaq(expandedFaq === index ? null : index)}
                        className="w-full p-4 text-left hover:bg-slate-700/30 transition-colors"
                      >
                        <div className="flex items-center justify-between">
                          <h3 className="text-white type-entry pr-4">{faq.question}</h3>
                          <svg
                            className={`w-5 h-5 text-slate-400 transform transition-transform ${
                              expandedFaq === index ? 'rotate-180' : ''
                            }`}
                            fill="none"
                            stroke="currentColor"
                            viewBox="0 0 24 24"
                          >
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
                          </svg>
                        </div>
                      </button>
                      {expandedFaq === index && (
                        <div className="px-4 pb-4">
                          <p className="text-slate-300">{faq.answer}</p>
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            )}

            {activeSection === 'shortcuts' && (
              <div className="bg-slate-800/50 rounded-xl border border-slate-700/50 p-6">
                <h2 className="type-entry text-white mb-4">Keyboard Shortcuts</h2>
                <p className="text-slate-400 mb-6">
                  Use these keyboard shortcuts for faster navigation.
                </p>
                <ShortcutList />
              </div>
            )}

            {activeSection === 'troubleshooting' && (
              <div className="space-y-6">
                <div className="bg-slate-800/50 rounded-xl border border-slate-700/50 p-6">
                  <h2 className="type-entry text-white mb-4">Common Issues</h2>
                  
                  <div className="space-y-4">
                    <div id="camera" className="p-4 bg-slate-700/30 rounded-lg">
                      <h3 className="text-white type-entry mb-2">Camera not working</h3>
                      <ul className="type-body text-slate-300 space-y-1 list-disc list-inside">
                        <li>If the browser blocked the camera for this site, open its site settings (the icon beside the address), set Camera to Allow, then go back to the dashboard and press Start watching</li>
                        <li>Make sure no other app is using the camera</li>
                        <li>Try refreshing the page</li>
                        <li>Check that the camera is turned on in the system&apos;s privacy settings</li>
                      </ul>
                    </div>

                    <div className="p-4 bg-slate-700/30 rounded-lg">
                      <h3 className="text-white type-entry mb-2">Server AI analysis not running</h3>
                      <ul className="type-word text-slate-300 space-y-1 list-disc list-inside">
                        <li>Ensure Ollama is running locally</li>
                        <li>Check that required models are installed</li>
                        <li>Verify network connection for cloud fallback</li>
                      </ul>
                    </div>

                    <div id="notifications" className="p-4 bg-slate-700/30 rounded-lg">
                      <h3 className="text-white type-entry mb-2">Notifications not appearing</h3>
                      <ul className="type-body text-slate-300 space-y-1 list-disc list-inside">
                        <li>If the browser blocked notifications for this site, open its site settings (the icon beside the address) and set Notifications to Allow</li>
                        <li>Enable browser notifications in system settings</li>
                        <li>Check Settings → Notifications in SafeOS</li>
                        <li>Ensure you&apos;re not in Quiet Hours mode</li>
                      </ul>
                    </div>
                  </div>
                </div>

                <div className="bg-amber-500/10 border border-amber-500/30 rounded-xl p-6">
                  <h3 className="text-amber-400 type-entry mb-2">Still having issues?</h3>
                  <p className="text-slate-300 type-body">
                    If you&apos;re still experiencing problems, please reach out to our support team with
                    details about your browser, device, and the specific issue you&apos;re facing.
                  </p>
                </div>
              </div>
            )}

            {activeSection === 'contact' && (
              <div className="bg-slate-800/50 rounded-xl border border-slate-700/50 p-6">
                <h2 className="type-entry text-white mb-4">Contact Support</h2>
                <p className="text-slate-300 mb-6">
                  Need help? Reach out through any of these channels:
                </p>

                <div className="grid sm:grid-cols-2 gap-4">
                  <a
                    href="https://github.com/framerslab/safeos/issues"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="p-4 bg-slate-700/30 rounded-lg hover:bg-slate-700/50 transition-colors"
                  >
                    <span className="text-slate-300">{contactIcons.github}</span>
                    <h3 className="text-white type-entry mt-2">GitHub Issues</h3>
                    <p className="type-word text-slate-400">Report bugs and request features</p>
                  </a>

                  <a
                    href="mailto:team@frame.dev"
                    className="p-4 bg-slate-700/30 rounded-lg hover:bg-slate-700/50 transition-colors"
                  >
                    <span className="text-slate-300">{contactIcons.email}</span>
                    <h3 className="text-white type-entry mt-2">Email Support</h3>
                    <p className="type-word text-slate-400">team@frame.dev</p>
                  </a>

                  <a
                    href="https://twitter.com/framedev"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="p-4 bg-slate-700/30 rounded-lg hover:bg-slate-700/50 transition-colors"
                  >
                    <span className="text-slate-300">{contactIcons.twitter}</span>
                    <h3 className="text-white type-entry mt-2">Twitter/X</h3>
                    <p className="type-word text-slate-400">@framedev</p>
                  </a>
                </div>
              </div>
            )}

            {/* The contact line closes every part of Help but Contact Support, whose cards say the same. */}
            {activeSection !== 'contact' && (
              <ContactLine className="mt-6 text-slate-100" ask="Still stuck? Tell us your device, your browser and what you saw." />
            )}
          </main>
        </div>
      </div>
    </div>
  );
}



























