import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type MouseEvent as ReactMouseEvent,
  type TouchEvent as ReactTouchEvent,
  type WheelEvent as ReactWheelEvent,
} from 'react';
import { orderDeckCards } from './relationshipOrder';
import { promptTypingFrames, tokenizePrompt, type PromptFrame } from './promptTyping';
import promptPinyin from './promptPinyin.json';
import { selfCards } from './selfCards';

type Card = {
  id: string;
  index: string;
  name: string;
  subtitle: string;
  description: string;
  accent: string;
  soft: string;
  ink: string;
  fixedAtEnd?: boolean;
};

type Screen = 'select' | 'use' | 'journey' | 'deck';

type DeckLayoutPhase = 'showcase' | 'moving' | 'focused' | 'exiting';

const carouselQuery = '(max-width: 1180px)';
const compactDeckQuery = '(max-width: 1100px), (max-width: 1380px) and (max-aspect-ratio: 3/2), (max-width: 1380px) and (any-pointer: coarse), (max-height: 600px)';

function useMediaQuery(query: string) {
  const [matches, setMatches] = useState(() => window.matchMedia(query).matches);
  useEffect(() => {
    const media = window.matchMedia(query);
    const update = () => setMatches(media.matches);
    update();
    media.addEventListener('change', update);
    return () => media.removeEventListener('change', update);
  }, [query]);
  return matches;
}

function centerCarouselCard(container: HTMLElement, target: HTMLElement, behavior: ScrollBehavior) {
  const offset = target.getBoundingClientRect().left - container.getBoundingClientRect().left;
  container.scrollTo({ left: container.scrollLeft + offset - (container.clientWidth - target.offsetWidth) / 2, behavior });
}

function CarouselNavigation({ items, selectedId, onSelect }: {
  items: Card[];
  selectedId: string;
  onSelect: (card: Card) => void;
}) {
  return (
    <nav className="carousel-navigation" aria-label="卡组选择">
      <span className="carousel-hint">左右滑动，选择你的卡组</span>
      <div className="carousel-pages">
        {items.map((item) => (
          <button key={item.id} type="button" aria-label={`选择${item.name}`} aria-current={item.id === selectedId ? 'true' : undefined} onClick={() => onSelect(item)}>
            <span />
          </button>
        ))}
      </div>
      <span className="carousel-count" aria-live="polite" aria-atomic="true">{items.findIndex((item) => item.id === selectedId) + 1} / {items.length}</span>
    </nav>
  );
}

const cards: Card[] = [
  {
    id: 'begin',
    index: '01',
    name: '启程',
    subtitle: 'THE BEGINNING',
    description: '向未知迈出一步。',
    accent: '#f0b84b',
    soft: '#fff3d8',
    ink: '#5f4000',
  },
  {
    id: 'balance',
    index: '02',
    name: '平衡',
    subtitle: 'THE BALANCE',
    description: '找到舒适与边界',
    accent: '#64aa8e',
    soft: '#e4f5ee',
    ink: '#1f5946',
  },
  {
    id: 'courage',
    index: '03',
    name: '勇气',
    subtitle: 'THE COURAGE',
    description: '探索心理的边界与欲望',
    accent: '#e77962',
    soft: '#ffebe6',
    ink: '#72291b',
  },
  {
    id: 'insight',
    index: '04',
    name: '洞察',
    subtitle: 'THE INSIGHT',
    description: '理解身体的真实反馈',
    accent: '#8c79dc',
    soft: '#eeeaff',
    ink: '#3d2c7a',
  },
  {
    id: 'new-moon',
    index: '05',
    name: '新月',
    subtitle: 'THE NEW MOON',
    description: '进入日常，享受当下的时光',
    accent: '#5f8fc5',
    soft: '#e6f1fb',
    ink: '#214c79',
  },
];

// Temporary deck labels and cards until the authored relationship content is added.
const relationshipCards: Card[] = [
  { id: 'relation-listen', index: '01', name: '关系卡组 A', subtitle: 'RELATION A', description: '关系探索占位卡组 · 10 张卡牌', accent: '#c98879', soft: '#f9eae5', ink: '#713d35' },
  { id: 'relation-boundary', index: '02', name: '关系卡组 B', subtitle: 'RELATION B', description: '关系探索占位卡组 · 10 张卡牌', accent: '#88a6a0', soft: '#e8f1ee', ink: '#365d56' },
  { id: 'relation-together', index: '03', name: '关系卡组 C', subtitle: 'RELATION C', description: '关系探索占位卡组 · 10 张卡牌', accent: '#9c8cbd', soft: '#f0ecf7', ink: '#51436d' },
];

const allCards = [...cards, ...relationshipCards];

function createPlaceholderDeck(deck: Card): Card[] {
  const isRelationship = relationshipCards.some((item) => item.id === deck.id);
  return Array.from({ length: isRelationship ? 10 : 5 }, (_, cardIndex) => {
    const number = String(cardIndex + 1).padStart(2, '0');

    return {
      id: `${deck.id}-placeholder-${number}`,
      index: number,
      name: `占位卡牌 ${number}`,
      subtitle: `${deck.subtitle.replace('THE ', '')} · CARD ${number}`,
      description: `${deck.name}卡组的第 ${cardIndex + 1} 张占位卡牌，内容将在后续补充。`,
      accent: deck.accent,
      soft: deck.soft,
      ink: deck.ink,
      fixedAtEnd: deck.id === 'relation-together' && cardIndex >= 8,
    };
  });
}

const deckCardsById: Record<string, Card[]> = Object.fromEntries(
  cards.map((group) => [group.id, selfCards.filter((item) => item.group === group.id).map((item) => ({
    ...group,
    id: `self-card-${item.number}`,
    index: String(item.number).padStart(2, '0'),
    name: `卡牌 ${String(item.number).padStart(2, '0')}`,
    subtitle: group.subtitle,
    description: item.text,
  }))]),
);

function getDeckCards(card: Card) {
  return deckCardsById[card.id] ?? createPlaceholderDeck(card);
}

function splitCardPrompt(text: string) {
  return text.split('\n');
}
const compactCardEnterMs = 240;
const compactCardExitMs = 140;

function useProgressivePrompt(description: string, cardMotion: number, revealed: boolean, reducedMotion: boolean) {
  const parts = splitCardPrompt(description);
  const [current, setCurrent] = useState<{ cardMotion: number; description: string; frame: PromptFrame } | null>(null);
  const [skippedCardMotion, setSkippedCardMotion] = useState<number | null>(null);
  const skipped = skippedCardMotion === cardMotion;

  useEffect(() => {
    if (!revealed || reducedMotion || skipped) return;
    const parts = splitCardPrompt(description);
    const frames = promptTypingFrames(parts, tokenizePrompt(parts, promptPinyin));
    let timer: number;
    const advance = () => {
      const next = frames.next();
      if (next.done) return;
      setCurrent({ cardMotion, description, frame: next.value.frame });
      timer = window.setTimeout(advance, next.value.delay);
    };
    // Let the new heading settle before the first key appears.
    timer = window.setTimeout(advance, compactCardEnterMs);
    return () => window.clearTimeout(timer);
  }, [cardMotion, description, revealed, reducedMotion, skipped]);

  const typedFrame = current?.cardMotion === cardMotion && current.description === description ? current.frame : null;
  const frame = reducedMotion || skipped
    ? { text: parts, composition: '', part: 0 }
    : typedFrame ?? { text: [], composition: '', part: 0 };
  const canShowFull = revealed && !reducedMotion && !skipped
    && !parts.every((part, index) => part === frame.text[index]);

  function showFull() {
    if (canShowFull) setSkippedCardMotion(cardMotion);
  }

  return { parts, frame, canShowFull, showFull };
}

function ProgressiveCardPrompt({ parts, frame }: { parts: string[]; frame: PromptFrame }) {
  return (
    <div className="deck-card-prompt-copy" role="group" aria-label={parts.join(' ')}>
      {parts.map((part, index) => (
        <div className="deck-prompt-paragraph" key={index} aria-hidden="true">
          <p className="deck-card-prompt-measure">{part}</p>
          <p className="deck-card-prompt-reveal">
            {frame.text[index]}
            {frame.part === index && frame.composition && (
              <span className="deck-prompt-composition" lang="zh-Latn">{frame.composition}</span>
            )}
          </p>
        </div>
      ))}
    </div>
  );
}

const particles = Array.from({ length: 84 }, (_, index) => {
  const angle = (index * 137.508 * Math.PI) / 180;
  const reach = 34 + (index % 8) * 7;

  return {
    id: index,
    style: {
      '--particle-x': `${Math.cos(angle) * reach}vw`,
      '--particle-y': `${Math.sin(angle) * reach}vh`,
      '--particle-delay': `${-((index * 0.073) % 1.9)}s`,
      '--particle-duration': `${1.35 + (index % 7) * 0.12}s`,
      '--particle-size': `${1 + (index % 4) * 0.7}px`,
    } as CSSProperties,
  };
});

const deckMotes = Array.from({ length: 16 }, (_, index) => ({
  id: index,
  style: {
    left: `${7 + ((index * 37) % 88)}%`,
    top: `${8 + ((index * 53) % 82)}%`,
    '--mote-x': `${-28 + ((index * 19) % 58)}px`,
    '--mote-y': `${-34 + ((index * 23) % 70)}px`,
    '--mote-size': `${1.2 + (index % 4) * 0.75}px`,
    '--mote-blur': `${index % 5 === 0 ? 2.5 : index % 3 === 0 ? 1 : 0}px`,
    '--mote-opacity': `${0.24 + (index % 4) * 0.1}`,
    '--mote-delay': `${-(index * 1.7)}s`,
    '--mote-duration': `${13 + (index % 6) * 3}s`,
  } as CSSProperties,
}));

const journeyExitMotes = Array.from({ length: 132 }, (_, index) => {
  const left = 4 + ((index * 47) % 92);
  const top = 3 + ((index * 71) % 94);
  const angle = (index * 137.508 * Math.PI) / 180;
  const burstReach = 45 + (index % 9) * 4;

  return {
    id: index,
    style: {
      left: `${left}%`,
      top: `${top}%`,
      '--exit-mote-size': `${1.5 + (index % 5) * 0.72}px`,
      '--exit-mote-opacity': `${0.38 + (index % 6) * 0.1}`,
      '--exit-mote-delay': `${3.72 + (index % 19) * 0.045}s`,
      '--exit-gather-x': `${50 - left}vw`,
      '--exit-gather-y': `${50 - top}vh`,
      '--exit-burst-x': `${Math.cos(angle) * burstReach}vw`,
      '--exit-burst-y': `${Math.sin(angle) * burstReach}vh`,
    } as CSSProperties,
  };
});

function cardStyle(card: Card) {
  return {
    '--card-accent': card.accent,
    '--card-soft': card.soft,
    '--card-ink': card.ink,
  } as CSSProperties;
}

function deckCardStyle(card: Card, deckTheme: Card) {
  return {
    ...cardStyle(card),
    '--card-accent': deckTheme.accent,
  } as CSSProperties;
}

const artworkAnimationEpoch = typeof performance === 'undefined' ? 0 : performance.now();
const backgroundMusicUrl = '';
const musicIconUrl = '';

function CardArtwork({ card }: { card: Card }) {
  const [animationDelay] = useState(() => {
    if (typeof performance === 'undefined') return 0;
    return -(performance.now() - artworkAnimationEpoch);
  });

  return (
    <div
      className="card-art"
      style={{ '--art-animation-delay': `${animationDelay}ms` } as CSSProperties}
      aria-hidden="true"
    >
      <span className="orbit-layer orbit-layer-large">
        <span className="orbit" />
        <span className="spark spark-one" />
        <span className="spark spark-three" />
      </span>
      <span className="orbit-layer orbit-layer-small">
        <span className="orbit" />
        <span className="spark spark-two" />
      </span>
      <span className="art-core">
        <span>{card.index}</span>
      </span>
    </div>
  );
}

function ContactControl() {
  const [isOpen, setIsOpen] = useState(false);
  const contactRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!isOpen) return;

    function closeOnOutsideClick(event: PointerEvent) {
      const target = event.target;
      if (target instanceof Node && !contactRef.current?.contains(target)) {
        setIsOpen(false);
      }
    }

    function closeOnEscape(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        setIsOpen(false);
      }
    }

    document.addEventListener('pointerdown', closeOnOutsideClick);
    document.addEventListener('keydown', closeOnEscape);

    return () => {
      document.removeEventListener('pointerdown', closeOnOutsideClick);
      document.removeEventListener('keydown', closeOnEscape);
    };
  }, [isOpen]);

  return (
    <div className="contact-control" ref={contactRef}>
      <button
        className="contact-trigger"
        type="button"
        aria-expanded={isOpen}
        aria-controls="contact-details"
        onClick={() => setIsOpen((value) => !value)}
      >
        联系我们
      </button>

      {isOpen && (
        <div id="contact-details" className="contact-panel" aria-label="联系方式">
          <div className="contact-item">
            <span className="contact-label">邮箱</span>
            <a className="contact-value" href="mailto:mamingyang9975@gmail.com">
              mamingyang9975@gmail.com
            </a>
          </div>
          <div className="contact-item">
            <span className="contact-label">微信</span>
            <span className="contact-value">Yao11Jiu</span>
          </div>
        </div>
      )}
    </div>
  );
}

function MusicControl() {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const userPausedRef = useRef(false);
  const [isPlaying, setIsPlaying] = useState(false);
  const [autoplayBlocked, setAutoplayBlocked] = useState(false);

  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return undefined;

    audio.volume = 0.42;

    const syncPlayingState = () => setIsPlaying(!audio.paused);
    const handlePause = () => setIsPlaying(false);

    audio.addEventListener('play', syncPlayingState);
    audio.addEventListener('playing', syncPlayingState);
    audio.addEventListener('pause', handlePause);

    void audio.play().then(
      () => setAutoplayBlocked(false),
      () => setAutoplayBlocked(true),
    );

    return () => {
      audio.removeEventListener('play', syncPlayingState);
      audio.removeEventListener('playing', syncPlayingState);
      audio.removeEventListener('pause', handlePause);
    };
  }, []);

  useEffect(() => {
    if (!autoplayBlocked || isPlaying) return undefined;

    const startOnFirstInteraction = (event: Event) => {
      if (userPausedRef.current) return;
      if (event.target instanceof Element && event.target.closest('.music-toggle')) return;

      void audioRef.current?.play().then(
        () => setAutoplayBlocked(false),
        () => setAutoplayBlocked(true),
      );
    };

    document.addEventListener('pointerdown', startOnFirstInteraction, true);
    document.addEventListener('keydown', startOnFirstInteraction, true);

    return () => {
      document.removeEventListener('pointerdown', startOnFirstInteraction, true);
      document.removeEventListener('keydown', startOnFirstInteraction, true);
    };
  }, [autoplayBlocked, isPlaying]);

  function toggleMusic() {
    const audio = audioRef.current;
    if (!audio) return;

    if (audio.paused) {
      userPausedRef.current = false;
      void audio.play().then(
        () => setAutoplayBlocked(false),
        () => setAutoplayBlocked(true),
      );
      return;
    }

    userPausedRef.current = true;
    setAutoplayBlocked(false);
    audio.pause();
  }

  return (
    <div className="music-control">
      <audio
        ref={audioRef}
        src={backgroundMusicUrl}
        autoPlay
        loop
        preload="auto"
        playsInline
      />
      <button
        className={`music-toggle ${isPlaying ? 'is-playing' : 'is-paused'}`}
        type="button"
        aria-label={isPlaying ? '关闭背景音乐' : '播放背景音乐'}
        aria-pressed={isPlaying}
        title={isPlaying ? '关闭背景音乐' : '播放背景音乐'}
        onClick={toggleMusic}
      >
        <span className="music-icon-wrap" aria-hidden="true">
          <img className="music-icon" src={musicIconUrl} alt="" />
        </span>
      </button>
    </div>
  );
}

function Journey({ card, onComplete }: { card: Card; onComplete: () => void }) {
  const [phase, setPhase] = useState<'words' | 'lights'>('words');
  const needsEntering = card.id === 'courage' || card.id === 'new-moon';

  useEffect(() => {
    const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const lightTimer = window.setTimeout(() => setPhase('lights'), reduceMotion ? 350 : 2200);
    const completeTimer = window.setTimeout(onComplete, reduceMotion ? 900 : 5700);

    return () => {
      window.clearTimeout(lightTimer);
      window.clearTimeout(completeTimer);
    };
  }, [onComplete]);

  return (
    <main className={`journey-page journey-${phase}`} style={cardStyle(card)}>
      <div className="journey-ambient" aria-hidden="true" />

      <section className="journey-words" aria-live="polite">
        <p>
          现在，我们一起{needsEntering ? '进入' : ''}
          <strong>【{card.name}】</strong>
        </p>
      </section>

      <div className="light-tunnel" aria-hidden="true">
        <span className="tunnel-ring tunnel-ring-one" />
        <span className="tunnel-ring tunnel-ring-two" />
        <span className="tunnel-ring tunnel-ring-three" />
        <span className="tunnel-core" />
        {particles.map((particle) => (
          <span key={particle.id} className="light-particle" style={particle.style} />
        ))}
      </div>

      <button className="skip-journey" type="button" onClick={onComplete}>
        跳过动画 <span aria-hidden="true">→</span>
      </button>
    </main>
  );
}

function JourneyExit({ onComplete }: { onComplete: () => void }) {
  useEffect(() => {
    const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const completeTimer = window.setTimeout(onComplete, reduceMotion ? 1050 : 8300);

    return () => window.clearTimeout(completeTimer);
  }, [onComplete]);

  return (
    <section className="journey-exit" role="status" aria-live="polite" aria-label="旅程正在结束">
      <p className="journey-exit-words">现在，享受你自己的时刻。</p>
      <div className="journey-exit-motes" aria-hidden="true">
        {journeyExitMotes.map((mote) => (
          <span key={mote.id} className="journey-exit-mote" style={mote.style} />
        ))}
        <span className="journey-exit-core" />
        <span className="journey-exit-wash" />
      </div>
    </section>
  );
}

function Deck({ card, onReturn }: { card: Card; onReturn: () => void }) {
  const compactDeck = useMediaQuery(compactDeckQuery);
  const reducedMotion = useMediaQuery('(prefers-reduced-motion: reduce)');
  const [journeyDeck] = useState(() => {
    const groupSource = relationshipCards.some((item) => item.id === card.id) ? relationshipCards : cards;
    const initialGroupIndex = Math.max(groupSource.findIndex((item) => item.id === card.id), 0);
    const journeyGroups = [...groupSource.slice(initialGroupIndex), ...groupSource.slice(0, initialGroupIndex)];
    return journeyGroups.flatMap((group) => {
      const groupCards = getDeckCards(group);
      const orderedCards = groupSource === relationshipCards ? orderDeckCards(groupCards) : groupCards;
      return orderedCards.map((journeyCard, cardIndex) => ({ group, card: journeyCard, cardIndex }));
    });
  });
  const [activeIndex, setActiveIndex] = useState(0);
  const [stepIndex, setStepIndex] = useState(0);
  const [cardMotion, setCardMotion] = useState(0);
  const [actionNote, setActionNote] = useState('');
  const [isEnding, setIsEnding] = useState(false);
  const [layoutPhase, setLayoutPhase] = useState<DeckLayoutPhase>(() => {
    const shouldAnimate = !window.matchMedia(compactDeckQuery).matches
      && !window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    return shouldAnimate ? 'showcase' : 'focused';
  });
  const [isTransitioning, setIsTransitioning] = useState(() => (
    !window.matchMedia(compactDeckQuery).matches
      && !window.matchMedia('(prefers-reduced-motion: reduce)').matches
  ));
  const transitionTimers = useRef<number[]>([]);
  const readingAreaRef = useRef<HTMLDivElement>(null);
  const activeGroup = journeyDeck[stepIndex].group;
  const deckCards = journeyDeck.filter((item) => item.group.id === activeGroup.id).map((item) => item.card);
  const activeCard = deckCards[activeIndex];
  const isLastCard = stepIndex === journeyDeck.length - 1;
  const journeyProgress = ((stepIndex + 1) / journeyDeck.length) * 100;
  const progressLabel = `${String(stepIndex + 1).padStart(2, '0')} / ${String(journeyDeck.length).padStart(2, '0')}`;
  const prompt = useProgressivePrompt(activeCard.description, cardMotion, layoutPhase === 'focused' && !isEnding, reducedMotion);

  function revealPromptOnBackgroundClick(event: ReactMouseEvent<HTMLElement>) {
    if (!prompt.canShowFull || event.defaultPrevented || !(event.target instanceof Element)) return;
    if (event.target.closest('button, a, input, select, textarea, [role="progressbar"], .contact-panel')) return;
    if (window.getSelection()?.isCollapsed === false) return;
    prompt.showFull();
  }

  useLayoutEffect(() => {
    if (compactDeck && readingAreaRef.current) readingAreaRef.current.scrollTop = 0;
  }, [cardMotion, compactDeck]);

  function finishJourney() {
    if (isEnding) return;
    setIsEnding(true);
  }

  useEffect(() => {
    return () => {
      transitionTimers.current.forEach((timer) => window.clearTimeout(timer));
      transitionTimers.current = [];
    };
  }, []);

  useEffect(() => {
    const shouldAnimate = !window.matchMedia(compactDeckQuery).matches
      && !window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    if (!shouldAnimate) {
      setLayoutPhase('focused');
      setIsTransitioning(false);
      return;
    }

    setLayoutPhase('showcase');
    setIsTransitioning(true);

    const moveTimer = window.setTimeout(() => setLayoutPhase('moving'), 1420);
    const focusTimer = window.setTimeout(() => {
      setLayoutPhase('focused');
      setIsTransitioning(false);
    }, 2400);
    transitionTimers.current.push(moveTimer, focusTimer);

    return undefined;
  }, []);

  function showCard(nextIndex: number, note: string, nextStepIndex = stepIndex) {
    if (isTransitioning || isEnding) return;

    function revealCard() {
      setActiveIndex(nextIndex);
      setStepIndex(nextStepIndex);
      setCardMotion((value) => value + 1);
      setActionNote(note);
    }

    if (reducedMotion) {
      revealCard();
      setLayoutPhase('focused');
      return;
    }

    setIsTransitioning(true);
    setActionNote('');
    setLayoutPhase('exiting');

    if (compactDeck) {
      const swapTimer = window.setTimeout(() => {
        revealCard();
        setLayoutPhase('focused');
        setIsTransitioning(false);
      }, compactCardExitMs);
      transitionTimers.current.push(swapTimer);
      return;
    }

    const swapTimer = window.setTimeout(() => {
      revealCard();
      setLayoutPhase('showcase');

      const moveTimer = window.setTimeout(() => setLayoutPhase('moving'), 1420);
      const focusTimer = window.setTimeout(() => {
        setLayoutPhase('focused');
        setIsTransitioning(false);
      }, 2400);

      transitionTimers.current.push(moveTimer, focusTimer);
    }, 520);

    transitionTimers.current.push(swapTimer);
  }

  function exchangeCard() {
    if (activeCard.fixedAtEnd) return;
    const exchangeableCount = deckCards.filter((item) => !item.fixedAtEnd).length;
    if (exchangeableCount < 2) {
      setActionNote('当前卡组暂时只有这一张牌');
      return;
    }

    const offset = 1 + (cardMotion % (exchangeableCount - 1));
    const nextIndex = (activeIndex + offset) % exchangeableCount;
    showCard(nextIndex, '已为你换上一张不同的牌');
  }

  function skipCard() {
    const nextStep = journeyDeck[stepIndex + 1];
    showCard(nextStep.cardIndex, '已跳过，旅程继续', stepIndex + 1);
  }

  function nextCard() {
    if (isLastCard) {
      finishJourney();
      return;
    }

    const nextStep = journeyDeck[stepIndex + 1];
    showCard(nextStep.cardIndex, '已进入下一张牌', stepIndex + 1);
  }

  const progressBar = (
    <div className="deck-progress" role="progressbar" aria-label="卡牌旅程进度"
      aria-valuemin={1} aria-valuemax={journeyDeck.length} aria-valuenow={stepIndex + 1}>
      <span className="deck-progress-fill" style={{ '--deck-progress': `${journeyProgress}%` } as CSSProperties} />
    </div>
  );
  const nextButton = (
    <button className="deck-next-button" type="button" onClick={nextCard} disabled={isTransitioning || isEnding}>
      {isLastCard ? '结束这次旅程' : '下一步'} {!compactDeck && <span aria-hidden="true">→</span>}
    </button>
  );
  const exchangeButton = (
    <button className="deck-exchange-button" type="button" onClick={exchangeCard}
      disabled={isTransitioning || isEnding || Boolean(activeCard.fixedAtEnd)}>
      {!compactDeck && <span aria-hidden="true">↻</span>} 换一张牌
    </button>
  );
  const skipButton = !isLastCard && !activeCard.fixedAtEnd && (
    <button className="deck-skip-button" type="button" onClick={skipCard} disabled={isTransitioning || isEnding}>
      {compactDeck ? '跳过' : '跳过这张牌'}
    </button>
  );

  return (
    <main
      className={`deck-page deck-layout-${layoutPhase}${compactDeck ? ' deck-compact' : ''}${isEnding ? ' is-ending' : ''}`}
      style={{ ...cardStyle(activeGroup), '--deck-reader-enter': `${compactCardEnterMs}ms`, '--deck-reader-exit': `${compactCardExitMs}ms` } as CSSProperties}
      onClick={revealPromptOnBackgroundClick}
    >
      <div className="deck-atmosphere" aria-hidden="true">
        <span className="deck-ambient-glow" />
        {deckMotes.map((mote) => (
          <span key={mote.id} className="deck-mote" style={mote.style} />
        ))}
      </div>

      <header className="topbar deck-topbar">
        <div className="brand">
          <span className="brand-dot" aria-hidden="true" />
          <span>ARCANA</span>
        </div>
        {!compactDeck && <span className="brand-mark">今日旅程</span>}
        <div className="topbar-meta">
          {!compactDeck && <span className="step-label">{progressLabel}</span>}
          <ContactControl />
        </div>
      </header>

      <section
        className="deck-stage"
        aria-label={`${activeGroup.name}卡组，当前卡牌为${activeCard.name}`}
        aria-busy={isTransitioning}
      >
        <div
          className="deck-card-slot"
          ref={readingAreaRef}
          tabIndex={compactDeck ? 0 : undefined}
          role={compactDeck ? 'region' : undefined}
          aria-label={compactDeck ? '卡牌阅读区' : undefined}
          onKeyDown={(event) => {
            if (event.target === event.currentTarget && event.key === 'Enter' && prompt.canShowFull) {
              event.preventDefault();
              prompt.showFull();
            }
          }}
        >
          <article className="deck-reading-card" key={cardMotion} style={deckCardStyle(activeCard, activeGroup)}>
            {compactDeck ? (
              <div className="deck-reading-inner">
                <header className="deck-reading-heading">
                  <h1>{activeGroup.name}</h1>
                </header>
                <div className="deck-card-prompt">
                  <ProgressiveCardPrompt {...prompt} />
                </div>
              </div>
            ) : (
              <div className="deck-reading-inner">
                <div className="card-kicker">
                  <span>{activeCard.index}</span>
                  <span>{activeCard.subtitle}</span>
                </div>
                <CardArtwork card={activeCard} />
                <div className="active-card-copy"><h1>{activeCard.name}</h1></div>
              </div>
            )}
          </article>
        </div>

        <aside className="deck-actions">
          {compactDeck ? (
            <>
              <div className="deck-controls-meta">
                <span aria-hidden="true">{progressLabel}</span>
                <p className="deck-action-note" role="status">{actionNote}</p>
              </div>
              {progressBar}
              {nextButton}
              {exchangeButton}
              {!isLastCard && (
                <div className="deck-reading-footer">
                  {skipButton}
                  <button className="deck-inline-finish" type="button" onClick={finishJourney} disabled={isEnding || isTransitioning}>
                    结束旅程
                  </button>
                </div>
              )}
            </>
          ) : (
            <>
              <div className="deck-guidance">
                <span className="eyebrow">{activeGroup.name} · CARD DECK</span>
                <div className="deck-guidance-copy">
                  <ProgressiveCardPrompt {...prompt} />
                </div>
              </div>
              {exchangeButton}
              {progressBar}
              <div className="deck-forward-actions">
                {nextButton}
                {skipButton}
              </div>
              <p className="deck-action-note" aria-live="polite">{actionNote || '\u00a0'}</p>
            </>
          )}
        </aside>
      </section>

      {!compactDeck && <footer className="deck-footer">
        <button type="button" onClick={finishJourney}>结束这次旅程</button>
      </footer>}

      {isEnding && <JourneyExit onComplete={onReturn} />}
    </main>
  );
}

function AppContent() {
  const carouselLayout = useMediaQuery(carouselQuery);
  const [selectedId, setSelectedId] = useState(cards[0].id);
  const [selectedBySection, setSelectedBySection] = useState({ self: cards[0].id, relationship: relationshipCards[0].id });
  const [activeSection, setActiveSection] = useState<'self' | 'relationship'>(() =>
    window.location.hash === '#relationship' ? 'relationship' : 'self',
  );
  const [directoryOpen, setDirectoryOpen] = useState(false);
  const [recommendationTipKey, setRecommendationTipKey] = useState(0);
  const [descriptionMessageCardId, setDescriptionMessageCardId] = useState<string | null>(null);
  const [descriptionMessageKey, setDescriptionMessageKey] = useState(0);
  const [journeyEndMessageKey, setJourneyEndMessageKey] = useState(0);
  const [screen, setScreen] = useState<Screen>('select');
  const [used, setUsed] = useState(false);
  const activationTimer = useRef<number | null>(null);
  const recommendationTipTimer = useRef<number | null>(null);
  const descriptionMessageTimer = useRef<number | null>(null);
  const journeyEndTimer = useRef<number | null>(null);
  const selfGridRef = useRef<HTMLElement | null>(null);
  const relationshipGridRef = useRef<HTMLElement | null>(null);
  const restoringCarouselsRef = useRef(false);
  const carouselScrollRef = useRef<{ timer: number; section: 'self' | 'relationship'; initialId: string } | null>(null);
  const touchStartRef = useRef<{ x: number; y: number; scrollTop: number; maxScroll: number } | null>(null);
  const directoryTriggerRef = useRef<HTMLButtonElement | null>(null);
  const directoryPanelRef = useRef<HTMLElement | null>(null);
  const directoryCloseRef = useRef<HTMLButtonElement | null>(null);

  const selectedCard = allCards.find((card) => card.id === selectedId) ?? cards[0];
  const selfJourneyStart = cards[0];
  const selectedRelationshipCard = relationshipCards.find((card) => card.id === selectedBySection.relationship) ?? relationshipCards[0];

  function selectCard(card: Card, section: 'self' | 'relationship') {
    if (carouselScrollRef.current) {
      window.clearTimeout(carouselScrollRef.current.timer);
      carouselScrollRef.current = null;
    }
    const container = section === 'self' ? selfGridRef.current : relationshipGridRef.current;
    const sectionCards = section === 'self' ? cards : relationshipCards;
    const target = container?.querySelectorAll<HTMLElement>('.choice-card')[sectionCards.findIndex((item) => item.id === card.id)];
    if (carouselLayout && container && target) {
      centerCarouselCard(container, target, window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth');
    }
    if (section === 'self' && card.id === 'new-moon') {
      hideRecommendationTip();
      showJourneyEndMessage();
      return;
    }
    setSelectedBySection((current) => ({ ...current, [section]: card.id }));
    setSelectedId(card.id);
    setActiveSection(section);
    if (section === 'self') {
      if (card.id === 'begin') showRecommendationTip();
      else hideRecommendationTip();
      showCardDescription(card);
    }
  }

  function syncCarouselSelection(container: HTMLElement, section: 'self' | 'relationship', sectionCards: Card[]) {
    if (restoringCarouselsRef.current || !carouselLayout) return;
    const center = container.getBoundingClientRect().left + container.clientWidth / 2;
    const children = Array.from(container.querySelectorAll<HTMLElement>('.choice-card'));
    const closest = children.reduce((best, child, index) => {
      const bounds = child.getBoundingClientRect();
      const distance = Math.abs(bounds.left + bounds.width / 2 - center);
      return distance < best.distance ? { index, distance } : best;
    }, { index: 0, distance: Infinity });
    const card = sectionCards[closest.index];
    if (card && card.id !== selectedBySection[section]) {
      setSelectedBySection((current) => ({ ...current, [section]: card.id }));
      setSelectedId(card.id);
    }
    if (!card) return;
    const previousScroll = carouselScrollRef.current;
    if (previousScroll) window.clearTimeout(previousScroll.timer);
    const initialId = previousScroll?.section === section ? previousScroll.initialId : selectedBySection[section];
    const timer = window.setTimeout(() => {
      carouselScrollRef.current = null;
      if (card.id !== initialId) {
        hideRecommendationTip();
        showCardDescription(card);
      }
    }, 200);
    carouselScrollRef.current = { timer, section, initialId };
  }

  function navigateSection(section: 'self' | 'relationship') {
    if (section === activeSection) return;
    setActiveSection(section);
    if (window.location.hash !== `#${section}`) window.history.pushState(null, '', `#${section}`);
    requestAnimationFrame(() => document.getElementById(`${section}-title`)?.focus({ preventScroll: true }));
  }

  function closeDirectory(restoreFocus = true) {
    setDirectoryOpen(false);
    if (restoreFocus) requestAnimationFrame(() => directoryTriggerRef.current?.focus({ preventScroll: true }));
  }

  function chooseDirectorySection(section: 'self' | 'relationship') {
    const isCurrent = section === activeSection;
    closeDirectory(isCurrent);
    if (!isCurrent) navigateSection(section);
  }

  useEffect(() => {
    if (!directoryOpen) return;
    directoryCloseRef.current?.focus({ preventScroll: true });
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        closeDirectory();
      } else if (event.key === 'Tab') {
        const items = directoryPanelRef.current?.querySelectorAll<HTMLElement>('button:not(:disabled), a[href]');
        if (!items?.length) return;
        const first = items[0];
        const last = items[items.length - 1];
        if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
        else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
      }
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [directoryOpen]);

  useEffect(() => {
    const mobile = window.matchMedia(carouselQuery);
    const closeOnMobile = () => { if (mobile.matches) setDirectoryOpen(false); };
    mobile.addEventListener('change', closeOnMobile);
    return () => mobile.removeEventListener('change', closeOnMobile);
  }, []);

  function handlePanelWheel(event: ReactWheelEvent<HTMLDivElement>) {
    if (Math.abs(event.deltaY) < 15 || Math.abs(event.deltaY) <= Math.abs(event.deltaX)) return;
    const panel = event.currentTarget.querySelector<HTMLElement>(`#${activeSection}`);
    if (!panel) return;
    const atTop = panel.scrollTop <= 2;
    const atBottom = panel.scrollTop + panel.clientHeight >= panel.scrollHeight - 2;
    if (event.deltaY > 0 && atBottom && activeSection === 'self') navigateSection('relationship');
    if (event.deltaY < 0 && atTop && activeSection === 'relationship') navigateSection('self');
  }

  function handlePanelTouchStart(event: ReactTouchEvent<HTMLDivElement>) {
    touchStartRef.current = null;
    if (event.touches.length !== 1) return;
    const touch = event.touches[0];
    const panel = event.currentTarget.querySelector<HTMLElement>(`#${activeSection}`);
    if (!touch || !panel) return;
    touchStartRef.current = { x: touch.clientX, y: touch.clientY, scrollTop: panel.scrollTop, maxScroll: panel.scrollHeight - panel.clientHeight };
  }

  function handlePanelTouchEnd(event: ReactTouchEvent<HTMLDivElement>) {
    const start = touchStartRef.current;
    const touch = event.changedTouches[0];
    touchStartRef.current = null;
    if (!start || !touch || event.touches.length > 0) return;
    const dx = touch.clientX - start.x;
    const dy = touch.clientY - start.y;
    if (Math.abs(dy) < 55 || Math.abs(dy) < Math.abs(dx) * 1.35) return;
    if (dy < 0 && start.scrollTop >= start.maxScroll - 2 && activeSection === 'self') navigateSection('relationship');
    if (dy > 0 && start.scrollTop <= 2 && activeSection === 'relationship') navigateSection('self');
  }

  useEffect(() => {
    const syncHash = () => setActiveSection(window.location.hash === '#relationship' ? 'relationship' : 'self');
    window.addEventListener('popstate', syncHash);
    window.addEventListener('hashchange', syncHash);
    return () => { window.removeEventListener('popstate', syncHash); window.removeEventListener('hashchange', syncHash); };
  }, []);

  useLayoutEffect(() => {
    if (screen !== 'select') return;
    const bodyOverflow = document.body.style.overflow;
    const rootOverflow = document.documentElement.style.overflow;
    document.body.style.overflow = 'hidden';
    document.documentElement.style.overflow = 'hidden';
    window.scrollTo({ top: 0, behavior: 'instant' });
    return () => { document.body.style.overflow = bodyOverflow; document.documentElement.style.overflow = rootOverflow; };
  }, [screen]);

  useLayoutEffect(() => {
    if (screen !== 'select' || !carouselLayout) return;
    let timer = 0;
    const restoreSelection = () => {
      restoringCarouselsRef.current = true;
      window.clearTimeout(timer);
      for (const container of [selfGridRef.current, relationshipGridRef.current]) {
        const target = container?.querySelector<HTMLElement>('.choice-card[aria-pressed="true"]');
        if (container && target) centerCarouselCard(container, target, 'instant');
      }
      timer = window.setTimeout(() => { restoringCarouselsRef.current = false; }, 200);
    };
    const observer = new ResizeObserver(restoreSelection);
    for (const container of [selfGridRef.current, relationshipGridRef.current]) {
      if (container) observer.observe(container);
    }
    restoreSelection();
    return () => { observer.disconnect(); window.clearTimeout(timer); restoringCarouselsRef.current = false; };
  }, [screen, carouselLayout]);

  useEffect(() => {
    return () => {
      if (activationTimer.current !== null) {
        window.clearTimeout(activationTimer.current);
      }
      if (recommendationTipTimer.current !== null) {
        window.clearTimeout(recommendationTipTimer.current);
      }
      if (descriptionMessageTimer.current !== null) {
        window.clearTimeout(descriptionMessageTimer.current);
      }
      if (journeyEndTimer.current !== null) {
        window.clearTimeout(journeyEndTimer.current);
      }
      if (carouselScrollRef.current) {
        window.clearTimeout(carouselScrollRef.current.timer);
      }
    };
  }, []);

  function openCard(card = selectedCard) {
    setSelectedId(card.id);
    setActiveSection(relationshipCards.some((item) => item.id === card.id) ? 'relationship' : 'self');
    setUsed(false);
    setScreen('use');
  }

  function hideRecommendationTip() {
    if (recommendationTipTimer.current !== null) {
      window.clearTimeout(recommendationTipTimer.current);
      recommendationTipTimer.current = null;
    }
    setRecommendationTipKey(0);
  }

  function showRecommendationTip() {
    if (recommendationTipTimer.current !== null) {
      window.clearTimeout(recommendationTipTimer.current);
    }

    setRecommendationTipKey((value) => value + 1);
    recommendationTipTimer.current = window.setTimeout(() => {
      recommendationTipTimer.current = null;
      setRecommendationTipKey(0);
    }, 3720);
  }

  function showJourneyEndMessage() {
    if (descriptionMessageTimer.current !== null) {
      window.clearTimeout(descriptionMessageTimer.current);
      descriptionMessageTimer.current = null;
    }
    if (journeyEndTimer.current !== null) {
      window.clearTimeout(journeyEndTimer.current);
    }

    setDescriptionMessageCardId(null);
    setDescriptionMessageKey(0);
    setJourneyEndMessageKey((value) => value + 1);
    journeyEndTimer.current = window.setTimeout(() => {
      journeyEndTimer.current = null;
      setJourneyEndMessageKey(0);
    }, 3000);
  }

  function showCardDescription(card: Card) {
    if (journeyEndTimer.current !== null) {
      window.clearTimeout(journeyEndTimer.current);
      journeyEndTimer.current = null;
    }
    if (descriptionMessageTimer.current !== null) {
      window.clearTimeout(descriptionMessageTimer.current);
    }

    setJourneyEndMessageKey(0);
    setDescriptionMessageCardId(card.id);
    setDescriptionMessageKey((value) => value + 1);
    descriptionMessageTimer.current = window.setTimeout(() => {
      descriptionMessageTimer.current = null;
      setDescriptionMessageCardId(null);
      setDescriptionMessageKey(0);
    }, 3000);
  }

  function returnToCards() {
    if (activationTimer.current !== null) {
      window.clearTimeout(activationTimer.current);
      activationTimer.current = null;
    }
    setUsed(false);
    setScreen('select');
  }

  function activateCard() {
    if (used) return;

    setUsed(true);
    activationTimer.current = window.setTimeout(() => {
      activationTimer.current = null;
      setScreen('journey');
    }, 900);
  }

  if (screen === 'journey') {
    return <Journey card={selectedCard} onComplete={() => setScreen('deck')} />;
  }

  if (screen === 'deck') {
    return <Deck card={selectedCard} onReturn={returnToCards} />;
  }

  if (screen === 'use') {
    return (
      <main
        className="use-page"
        style={cardStyle(selectedCard)}
      >
        <header className="topbar use-topbar">
          <button className="text-button" type="button" onClick={returnToCards}>
            <span aria-hidden="true">←</span> 返回选择
          </button>
          <span className="brand-mark">ARC / 05</span>
          <div className="topbar-meta">
            <span className="step-label">02 / USE</span>
            <ContactControl />
          </div>
        </header>

        <section className="use-stage" aria-live="polite">
          <div className={`active-card ${used ? 'is-used' : ''}`}>
            <div className="active-card-inner">
              <div className="card-kicker">
                <span>{selectedCard.index}</span>
                <span>{selectedCard.subtitle}</span>
              </div>
              <CardArtwork card={selectedCard} />
              <div className="active-card-copy">
                <h1>{selectedCard.name}</h1>
                <p>{selectedCard.description}</p>
              </div>
            </div>
          </div>

          <div className="use-copy">
            <span className="eyebrow">当前卡牌</span>
            <h2>{used ? '卡牌已生效' : `准备使用「${selectedCard.name}」`}</h2>
            <p>
              {used
                ? '正在为你开启这组卡牌……'
                : selectedCard.id === 'new-moon'
                  ? '新月模块暂时没有卡牌，将从启程模块开始旅程。'
                  : `确认后，这张卡牌将带你进入对应的${relationshipCards.some((item) => item.id === selectedCard.id) ? '十张' : '多张'}卡牌卡组。`}
            </p>
            <button
              className="primary-button use-button"
              type="button"
              onClick={activateCard}
              disabled={used}
            >
              {used ? '已使用' : '使用这张卡牌'}
              {!used && <span aria-hidden="true">↗</span>}
            </button>
          </div>
        </section>
      </main>
    );
  }

  return (
    <main
      className={`select-page section-${activeSection}`}
    >
      <header className="topbar" inert={directoryOpen}>
        <div className="brand">
          <span className="brand-dot" aria-hidden="true" />
          <span>ARCANA</span>
          <button ref={directoryTriggerRef} className="directory-trigger" type="button" aria-expanded={directoryOpen} aria-controls="exploration-directory" onClick={() => setDirectoryOpen(true)}>目录</button>
        </div>
        <p>让此刻的直觉，为你指引下一步</p>
        <div className="topbar-meta">
          <nav className="exploration-nav" aria-label="探索主题">
            <a href="#self" aria-current={activeSection === 'self' ? 'location' : undefined} onClick={(event) => { event.preventDefault(); navigateSection('self'); }}>自我探索</a>
            <a href="#relationship" aria-current={activeSection === 'relationship' ? 'location' : undefined} onClick={(event) => { event.preventDefault(); navigateSection('relationship'); }}>关系探索</a>
          </nav>
          <ContactControl />
        </div>
      </header>

      <div className="exploration-viewport" inert={directoryOpen} onWheel={handlePanelWheel} onTouchStart={handlePanelTouchStart} onTouchEnd={handlePanelTouchEnd} onTouchCancel={() => { touchStartRef.current = null; }}>
      <div className="exploration-track">
      <section className="exploration-section" id="self" aria-labelledby="self-title" inert={activeSection !== 'self'} aria-hidden={activeSection !== 'self'}>
      <section className="selection-intro">
        <div className="selection-copy">
          <span className="selection-note">整个旅程从左至右依次推进，强度也会逐步提升</span>
          <span className="eyebrow">你可以从任意一个节点进入旅程</span>
        </div>
        <h1 id="self-title" tabIndex={-1}>此刻，你的身体想要什么？</h1>
      </section>

      <section ref={selfGridRef} className="card-grid" aria-label="自我探索卡组" onScroll={(event) => syncCarouselSelection(event.currentTarget, 'self', cards)}>
        {cards.map((card) => {
          const selected = card.id === selectedBySection.self;
          const isShowingDescription =
            card.id === descriptionMessageCardId && descriptionMessageKey > 0;

          return (
            <button
              key={card.id}
              className={`choice-card ${selected ? 'is-selected' : ''}`}
              style={cardStyle(card)}
              type="button"
              aria-pressed={selected}
              aria-describedby={
                isShowingDescription
                  ? `card-description-message-${card.id}`
                  : card.id === 'begin' && selected && recommendationTipKey > 0
                    ? 'begin-recommendation-tip'
                  : card.id === 'new-moon' && journeyEndMessageKey > 0
                    ? 'journey-end-message'
                  : undefined
              }
              onClick={() => selectCard(card, 'self')}
              onDoubleClick={() => {
                if (card.id !== 'new-moon') openCard(card);
              }}
            >
              {card.id === 'begin' && (
                <span className="recommendation-badge">推荐</span>
              )}
              {card.id === 'begin' && selected && recommendationTipKey > 0 && (
                <span
                  key={`recommendation-tip-${recommendationTipKey}`}
                  id="begin-recommendation-tip"
                  className="recommendation-tip"
                  role="status"
                >
                  最深度的体验
                </span>
              )}
              {isShowingDescription && (
                <span
                  key={descriptionMessageKey}
                  id={`card-description-message-${card.id}`}
                  className="card-description-message"
                  role="status"
                >
                  {card.description}
                </span>
              )}
              {card.id === 'new-moon' && journeyEndMessageKey > 0 && (
                <span
                  key={journeyEndMessageKey}
                  id="journey-end-message"
                  className="journey-end-message"
                  role="status"
                >
                  这趟旅程到这里就结束啦
                </span>
              )}
              <span className="card-kicker">
                <span>{card.index}</span>
                <span>{card.subtitle}</span>
              </span>
              <CardArtwork card={card} />
              <span className="choice-card-copy">
                <strong>{card.name}</strong>
                <span>{card.description}</span>
              </span>
              <span className="selection-check" aria-hidden="true">✓</span>
            </button>
          );
        })}
      </section>

      <CarouselNavigation items={cards} selectedId={selectedBySection.self} onSelect={(card) => selectCard(card, 'self')} />
      <a className="section-next" href="#relationship" onClick={(event) => { event.preventDefault(); navigateSection('relationship'); }}>关系探索<span aria-hidden="true">↓</span></a>

      <footer className="selection-footer">
        <div className="selected-summary">
          <span>我们将从<strong>{selfJourneyStart.name}</strong>开始</span>
        </div>
        <button className="primary-button" type="button" onClick={() => openCard(selfJourneyStart)}>
          进入卡牌 <span aria-hidden="true">→</span>
        </button>
      </footer>
      </section>

      <section className="exploration-section relationship-section" id="relationship" aria-labelledby="relationship-title" inert={activeSection !== 'relationship'} aria-hidden={activeSection !== 'relationship'}>
        <a className="section-previous" href="#self" onClick={(event) => { event.preventDefault(); navigateSection('self'); }}>自我探索<span aria-hidden="true">↑</span></a>
        <section className="selection-intro">
          <div className="selection-copy">
            <span className="selection-note">从相遇、靠近到彼此理解，按照自己的节奏探索</span>
            <span className="eyebrow">你可以从任意一个卡组进入</span>
          </div>
          <h1 id="relationship-title" tabIndex={-1}>关系中，你想看见什么？</h1>
        </section>
        <section ref={relationshipGridRef} className="card-grid relationship-grid" aria-label="关系探索卡组" onScroll={(event) => syncCarouselSelection(event.currentTarget, 'relationship', relationshipCards)}>
          {relationshipCards.map((card) => (
            <button key={card.id} className={`choice-card ${selectedBySection.relationship === card.id ? 'is-selected' : ''}`}
              style={cardStyle(card)} type="button" aria-pressed={selectedBySection.relationship === card.id}
              aria-describedby={card.id === descriptionMessageCardId && descriptionMessageKey > 0 ? `card-description-message-${card.id}` : undefined}
              onClick={() => selectCard(card, 'relationship')} onDoubleClick={() => openCard(card)}>
              {card.id === descriptionMessageCardId && descriptionMessageKey > 0 && (
                <span key={descriptionMessageKey} id={`card-description-message-${card.id}`} className="card-description-message" role="status">{card.description}</span>
              )}
              <span className="card-kicker"><span>{card.index}</span><span>{card.subtitle}</span></span>
              <CardArtwork card={card} />
              <span className="choice-card-copy"><strong>{card.name}</strong><span>{card.description}</span></span>
              <span className="selection-check" aria-hidden="true">✓</span>
            </button>
          ))}
        </section>
        <CarouselNavigation items={relationshipCards} selectedId={selectedBySection.relationship} onSelect={(card) => selectCard(card, 'relationship')} />
        <footer className="selection-footer">
          <div className="selected-summary"><span>当前选择</span><strong>{selectedRelationshipCard.name}</strong><span className="summary-description">{selectedRelationshipCard.description}</span></div>
          <button className="primary-button" type="button" onClick={() => openCard(selectedRelationshipCard)}>进入卡牌 <span aria-hidden="true">→</span></button>
        </footer>
      </section>
      </div>
      </div>
      <div className={`directory-layer ${directoryOpen ? 'is-open' : ''}`} inert={!directoryOpen} aria-hidden={!directoryOpen}>
        <button className="directory-backdrop" type="button" tabIndex={-1} aria-label="关闭目录" onClick={() => closeDirectory()} />
        <aside className="directory-panel" id="exploration-directory" ref={directoryPanelRef} role="dialog" aria-modal="true" aria-labelledby="directory-title">
          <div className="directory-heading">
            <h2 id="directory-title">目录</h2>
            <button ref={directoryCloseRef} className="directory-close" type="button" aria-label="关闭目录" onClick={() => closeDirectory()}>×</button>
          </div>
          <nav className="directory-links" aria-label="探索主题">
            <a href="#self" aria-current={activeSection === 'self' ? 'page' : undefined} onClick={(event) => { event.preventDefault(); chooseDirectorySection('self'); }}><span>自我探索</span><span aria-hidden="true">↗</span></a>
            <a href="#relationship" aria-current={activeSection === 'relationship' ? 'page' : undefined} onClick={(event) => { event.preventDefault(); chooseDirectorySection('relationship'); }}><span>关系探索</span><span aria-hidden="true">↗</span></a>
          </nav>
        </aside>
      </div>
    </main>
  );
}

export default function App() {
  const [showIntro, setShowIntro] = useState(() => (
    !window.matchMedia('(prefers-reduced-motion: reduce)').matches
  ));

  useEffect(() => {
    if (!showIntro) return undefined;
    const timer = window.setTimeout(() => setShowIntro(false), 3000);
    return () => window.clearTimeout(timer);
  }, [showIntro]);

  return (
    <>
      <div className={showIntro ? 'intro-home' : undefined} inert={showIntro}>
        <AppContent />
      </div>
      {showIntro && (
        <div className="intro-screen" role="status">
          <p>关于自己，关于关系</p>
        </div>
      )}
    </>
  );
}
