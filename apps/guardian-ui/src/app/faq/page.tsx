'use client';

/**
 * FAQ Page
 *
 * The questions people ask about SafeOS Guardian, in five groups, each answer
 * linking into How it works or a post. The questions and answers are in
 * ./questions, which the layout also reads for the FAQPage data. Each
 * question is a heading that holds its button; every answer stays in the
 * served page, shut ones out of the tab order and hidden from screen readers
 * until opened.
 *
 * @module app/faq/page
 */

import { useState } from 'react';
import Link from 'next/link';
import { IconChevronDown, IconSearch } from '../../components/icons';
import { NotAMedicalDevice } from '../../components/NotAMedicalDevice';
import { FAQ_GROUPS, answerText, type AnswerPart, type FaqGroup } from './questions';

// =============================================================================
// Components
// =============================================================================

/** Emerald at 12:1 on the dark look, deep green at 9:1 on the light look; underlined, as the words around it are near its colour. */
const LINK_CLASS = 'text-[#6ee7b7] [html.light_&]:text-[#064e3b] underline underline-offset-2 hover:decoration-2';

/** One answer's words and links. A shut answer's links leave the tab order. */
function AnswerParts({ parts, open }: { parts: AnswerPart[]; open: boolean }) {
  return (
    <>
      {parts.map((part, index) => {
        if (typeof part === 'string') return <span key={index}>{part}</span>;
        const tabIndex = open ? undefined : -1;
        return part.href.startsWith('/') ? (
          <Link key={index} href={part.href} className={LINK_CLASS} tabIndex={tabIndex}>
            {part.text}
          </Link>
        ) : (
          <a key={index} href={part.href} target="_blank" rel="noopener noreferrer" className={LINK_CLASS} tabIndex={tabIndex}>
            {part.text}
          </a>
        );
      })}
    </>
  );
}

function FAQAccordion({
  id,
  question,
  answer,
  isOpen,
  onToggle,
}: {
  id: string;
  question: string;
  answer: AnswerPart[];
  isOpen: boolean;
  onToggle: () => void;
}) {
  return (
    <div className="border-b border-slate-700/50 last:border-0">
      <h3>
        <button
          type="button"
          onClick={onToggle}
          className="flex items-center justify-between w-full py-4 text-left group"
          aria-expanded={isOpen}
          aria-controls={`${id}-answer`}
          id={`${id}-question`}
        >
          <span className="font-medium text-white group-hover:underline underline-offset-2 pr-4">
            {question}
          </span>
          <IconChevronDown
            size={20}
            className={`flex-shrink-0 text-slate-400 transition-transform duration-200 ${
              isOpen ? 'rotate-180' : ''
            }`}
          />
        </button>
      </h3>
      <div
        id={`${id}-answer`}
        role="region"
        aria-labelledby={`${id}-question`}
        aria-hidden={!isOpen}
        className={`overflow-hidden transition-all duration-200 ${
          isOpen ? 'max-h-[200rem] pb-4' : 'max-h-0'
        }`}
      >
        <p className="text-slate-200 leading-relaxed">
          <AnswerParts parts={answer} open={isOpen} />
        </p>
      </div>
    </div>
  );
}

function FAQCategorySection({ category }: { category: FaqGroup }) {
  const [openIndex, setOpenIndex] = useState<number | null>(null);

  return (
    <section className="mb-12" aria-labelledby={`faq-group-${category.icon}`}>
      <h2
        id={`faq-group-${category.icon}`}
        className="text-lg font-semibold text-white mb-4 flex items-center gap-3"
      >
        <span aria-hidden="true" className="w-8 h-8 flex items-center justify-center bg-emerald-500/20 text-emerald-100 text-base font-mono rounded-lg border border-emerald-500/30">
          {category.icon}
        </span>
        {category.name}
      </h2>
      <div className="bg-slate-900 border border-slate-700 rounded-xl p-4">
        {category.items.map((item, index) => (
          <FAQAccordion
            key={item.question}
            id={`faq-${category.icon}-${index + 1}`}
            question={item.question}
            answer={item.answer}
            isOpen={openIndex === index}
            onToggle={() => setOpenIndex(openIndex === index ? null : index)}
          />
        ))}
      </div>
    </section>
  );
}

// =============================================================================
// Main Page
// =============================================================================

export default function FAQPage() {
  const [searchQuery, setSearchQuery] = useState('');

  // Filter FAQs based on search: the question and the answer's words, links' words included.
  const query = searchQuery.toLowerCase();
  const filteredCategories = searchQuery
    ? FAQ_GROUPS
        .map((category) => ({
          ...category,
          items: category.items.filter(
            (item) =>
              item.question.toLowerCase().includes(query) ||
              answerText(item).toLowerCase().includes(query)
          ),
        }))
        .filter((category) => category.items.length > 0)
    : FAQ_GROUPS;

  const totalQuestions = FAQ_GROUPS.reduce(
    (acc, cat) => acc + cat.items.length,
    0
  );

  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-950 via-slate-900 to-slate-950">
      {/* Header: the breadcrumb trail, Home then this page, on one row */}
      <header className="border-b border-slate-800 bg-slate-900/80 backdrop-blur-sm sticky top-0 z-30">
        <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="flex items-center justify-between h-16">
            <nav aria-label="Breadcrumb" className="min-w-0">
              <ol className="flex items-center gap-2 whitespace-nowrap">
                <li>
                  <Link href="/" className="text-slate-300 hover:text-white">
                    Home
                  </Link>
                </li>
                <li aria-hidden="true" className="text-slate-400">
                  ›
                </li>
                <li aria-current="page">
                  <h1 className="text-xl font-bold text-white">FAQ</h1>
                </li>
              </ol>
            </nav>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-12">
        {/* Hero */}
        <div className="text-center mb-12">
          <h2 className="text-3xl font-bold text-white mb-4">
            Frequently Asked Questions
          </h2>
          <p className="text-xl text-slate-200 max-w-2xl mx-auto mb-8">
            Setup, the alerts, Lost and Found, what leaves your device, offline use, the optional server and the
            tests. Each answer links the page or post that shows the code.
          </p>

          {/* Search */}
          <div className="max-w-md mx-auto">
            <div className="relative">
              <IconSearch
                size={20}
                className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-400"
              />
              <input
                type="text"
                aria-label="Search the questions"
                placeholder={`Search ${totalQuestions} questions...`}
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="w-full pl-12 pr-4 py-3 bg-slate-800 border border-slate-700 rounded-xl text-white placeholder:text-slate-300 [html.light_&]:placeholder:!text-[#374151] focus:outline-none focus:border-emerald-500 transition-colors"
              />
            </div>
          </div>
        </div>

        {/* Categories */}
        {filteredCategories.length > 0 ? (
          filteredCategories.map((category) => (
            <FAQCategorySection key={category.icon} category={category} />
          ))
        ) : (
          <div className="text-center py-12">
            <p className="text-slate-200 mb-4">
              No questions found matching &quot;{searchQuery}&quot;
            </p>
            <button
              onClick={() => setSearchQuery('')}
              className={LINK_CLASS}
            >
              Clear search
            </button>
          </div>
        )}

        <NotAMedicalDevice className="mt-4 text-slate-200 text-center max-w-2xl mx-auto" />

        {/* Still Have Questions? */}
        <section className="mt-16 text-center">
          <div className="p-8 bg-gradient-to-br from-emerald-500/10 to-blue-500/10 border border-emerald-500/30 rounded-2xl">
            <h2 className="text-xl font-semibold text-white mb-4">
              Still have questions?
            </h2>
            <p className="text-slate-200 mb-6">
              Write to the team, or open an issue on GitHub.
            </p>
            <div className="flex flex-col sm:flex-row items-center justify-center gap-4">
              <a
                href="mailto:team@frame.dev"
                className="key key--solid"
              >
                Email team@frame.dev
              </a>
              <a
                href="https://github.com/framerslab/safeos/issues"
                target="_blank"
                rel="noopener noreferrer"
                className="key key--outline"
              >
                Open GitHub Issue
              </a>
            </div>
          </div>
        </section>

        {/* Links */}
        <div className="mt-12 flex justify-center gap-4">
          <Link
            href="/about"
            className="link-row"
          >
            About SafeOS
          </Link>
          <Link
            href="/blog"
            className="link-row"
          >
            Read Our Blog
          </Link>
        </div>
      </main>
    </div>
  );
}
