/* ==========================================
   QUIZ ENGINE - runs every quiz-*.html. The page defines, in an inline script before this file:
     quizConfig              { storageKey, shareText?, redFlagResult?, questions: [{ id, text, options: [{ text, score, redFlag? }] }] }
     resultInterpretations   { key: { range: [min, max], title, color, description, recommendations, cta?, showCta?, showCrisis? } }
                             in order; the first one is also the result when no range matches.
                             description is one text or a list of paragraphs.
   ========================================== */

// Quiz State
class QuizState {
    constructor() {
        this.currentQuestion = 0;
        this.answers = new Array(quizConfig.questions.length).fill(null);
        this.score = 0;
        this.loadProgress();
    }

    selectAnswer(questionIndex, optionIndex, score) {
        // If there was a previous answer, subtract its score
        const question = quizConfig.questions[questionIndex];
        if (this.answers[questionIndex] !== null) {
            const previousScore = question.options[this.answers[questionIndex]].score;
            this.score -= previousScore;
        }

        // Add new answer and score
        this.answers[questionIndex] = optionIndex;
        this.score += score;
        this.saveProgress();
    }

    nextQuestion() {
        if (this.currentQuestion < quizConfig.questions.length - 1) {
            this.currentQuestion++;
            this.saveProgress();
            return true;
        }
        return false;
    }

    previousQuestion() {
        if (this.currentQuestion > 0) {
            this.currentQuestion--;
            this.saveProgress();
            return true;
        }
        return false;
    }

    getProgress() {
        return Math.round(((this.currentQuestion + 1) / quizConfig.questions.length) * 100);
    }

    saveProgress() {
        const progress = {
            currentQuestion: this.currentQuestion,
            answers: this.answers,
            score: this.score,
            timestamp: Date.now()
        };
        try {
            localStorage.setItem(quizConfig.storageKey, JSON.stringify(progress));
        } catch (e) {
            // The quiz keeps working in memory when storage is unavailable.
        }
    }

    loadProgress() {
        try {
            const saved = localStorage.getItem(quizConfig.storageKey);
            if (saved) {
                const data = JSON.parse(saved);
                // Only load if less than 24 hours old
                const questions = quizConfig.questions;
                const isFresh = Number.isFinite(data?.timestamp) && Date.now() - data.timestamp < 86400000;
                const hasValidAnswers = Array.isArray(data?.answers) && data.answers.length === questions.length;
                if (isFresh && hasValidAnswers) {
                    // Only trust answers that match an existing option; the
                    // score is recalculated rather than read from storage.
                    this.answers = data.answers.map((answer, index) =>
                        Number.isInteger(answer) && answer >= 0 && answer < questions[index].options.length ? answer : null
                    );
                    this.score = this.answers.reduce((total, answer, index) =>
                        answer === null ? total : total + questions[index].options[answer].score, 0);
                    this.currentQuestion = Math.min(Math.max(Number(data.currentQuestion) || 0, 0), questions.length - 1);
                }
            }
        } catch (e) {
            console.error('Error loading progress:', e);
        }
    }

    clearProgress() {
        try {
            localStorage.removeItem(quizConfig.storageKey);
        } catch (e) {
            // Nothing to remove without storage.
        }
    }

    hasRedFlag() {
        return this.answers.some((optionIndex, questionIndex) => {
            if (optionIndex === null) return false;
            const option = quizConfig.questions[questionIndex]?.options[optionIndex];
            return option?.redFlag === true;
        });
    }

    getResult() {
        const keys = Object.keys(resultInterpretations);
        let result = null;
        for (const key of keys) {
            const band = resultInterpretations[key];
            if (this.score >= band.range[0] && this.score <= band.range[1]) {
                result = { type: key, ...band };
                break;
            }
        }
        if (!result) result = { type: keys[0], ...resultInterpretations[keys[0]] };

        // A single answer marked redFlag (fear, aggression, control, isolation) must never get the reassuring
        // first result, whatever the total score, and always shows the crisis help.
        if (this.hasRedFlag()) {
            if (result.type === keys[0] && quizConfig.redFlagResult) {
                result = { type: quizConfig.redFlagResult, ...resultInterpretations[quizConfig.redFlagResult] };
            }
            result.showCrisis = true;
        }
        return result;
    }
}

// Quiz Controller
class QuizController {
    constructor() {
        this.state = new QuizState();
        this.initializeElements();
        this.attachEventListeners();
        this.checkResumeQuiz();
    }

    initializeElements() {
        // Intro elements
        this.introSection = document.querySelector('.quiz-intro');
        this.startBtn = document.getElementById('startQuizBtn');

        // Quiz elements
        this.quizSection = document.getElementById('quizSection');
        this.questionCard = document.getElementById('questionCard');
        this.questionText = document.getElementById('questionText');
        this.optionsContainer = document.getElementById('optionsContainer');
        this.quizForm = document.getElementById('quizForm');
        this.prevBtn = document.getElementById('prevBtn');
        this.nextBtn = document.getElementById('nextBtn');

        // Progress elements
        this.currentQuestionEl = document.getElementById('currentQuestion');
        this.totalQuestionsEl = document.getElementById('totalQuestions');
        this.progressPercentEl = document.getElementById('progressPercent');
        this.progressFill = document.getElementById('progressFill');
        this.liveRegion = document.getElementById('liveRegion');

        // Results elements
        this.resultsSection = document.getElementById('resultsSection');
        this.resultsTitle = document.getElementById('resultsTitle');
        this.resultsDescription = document.getElementById('resultsDescription');
        this.recommendationsList = document.getElementById('recommendationsList');
        this.resultsCta = document.getElementById('resultsCta');
        this.ctaHeading = document.getElementById('ctaHeading');
        this.ctaDescription = document.getElementById('ctaDescription');
        this.ctaButton = document.getElementById('ctaButton');
        this.crisisHelp = document.getElementById('crisisHelp');

        // Set total questions
        if (this.totalQuestionsEl) {
            this.totalQuestionsEl.textContent = quizConfig.questions.length;
        }
    }

    attachEventListeners() {
        if (this.startBtn) {
            this.startBtn.addEventListener('click', () => this.startQuiz());
        }

        if (this.prevBtn) {
            this.prevBtn.addEventListener('click', () => this.handlePrevious());
        }

        if (this.nextBtn) {
            this.nextBtn.addEventListener('click', () => this.handleNext());
        }

        if (this.quizForm) {
            this.quizForm.addEventListener('submit', (event) => event.preventDefault());
        }
    }

    checkResumeQuiz() {
        try {
            const saved = localStorage.getItem(quizConfig.storageKey);
            if (!saved) return;
            const data = JSON.parse(saved);
            if (Date.now() - data.timestamp < 86400000 && data.currentQuestion > 0) {
                const resume = confirm('Chcete pokračovat v nedokončeném testu?');
                if (!resume) {
                    this.state.clearProgress();
                    this.state = new QuizState();
                }
            }
        } catch (e) {
            console.error('Error checking resume:', e);
        }
    }

    startQuiz() {
        this.trackEvent('quiz_started');
        this.introSection.style.display = 'none';
        this.quizSection.style.display = 'block';
        this.renderQuestion();
        this.questionText.setAttribute('tabindex', '-1');
        this.questionText.focus({ preventScroll: true });
    }

    renderQuestion(shouldScroll = true) {
        const questionIndex = this.state.currentQuestion;
        const question = quizConfig.questions[questionIndex];

        // Update progress
        this.updateProgress();

        // Update question text
        this.questionText.textContent = question.text;

        // Render options
        this.optionsContainer.innerHTML = '';
        question.options.forEach((option, index) => {
            const optionDiv = document.createElement('div');
            optionDiv.className = 'quiz-option';
            if (this.state.answers[questionIndex] === index) {
                optionDiv.classList.add('selected');
            }

            const radio = document.createElement('input');
            radio.type = 'radio';
            radio.name = `question-${question.id}`;
            radio.id = `q${question.id}-opt${index}`;
            radio.value = index;
            if (this.state.answers[questionIndex] === index) {
                radio.checked = true;
            }

            const label = document.createElement('label');
            label.htmlFor = radio.id;
            label.className = 'quiz-option-label';
            label.textContent = option.text;

            optionDiv.appendChild(radio);
            optionDiv.appendChild(label);

            // The native radio drives selection, so keyboard, mouse and
            // screen readers all see the same checked state.
            radio.addEventListener('change', () => {
                if (radio.checked) {
                    this.selectOption(questionIndex, index, option.score);
                }
            });

            // Clicks on the padding around the label select the radio too.
            optionDiv.addEventListener('click', (e) => {
                if (e.target === optionDiv) radio.click();
            });

            this.optionsContainer.appendChild(optionDiv);
        });

        // Update navigation buttons
        this.updateNavigationButtons();

        // Announce to screen readers
        this.announceToScreenReader(`Otázka ${questionIndex + 1} z ${quizConfig.questions.length}: ${question.text}`);

        // Only scroll when moving between questions
        if (shouldScroll) {
            const isMobile = window.innerWidth <= 768;
            if (!isMobile) {
                window.scrollTo({ top: this.quizSection.offsetTop - 94, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
            } else {
                // On mobile, scroll to keep question in view
                this.quizSection.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'start' });
            }
        }
    }

    selectOption(questionIndex, optionIndex, score) {
        this.state.selectAnswer(questionIndex, optionIndex, score);

        // Store current scroll position
        const scrollPos = window.scrollY || window.pageYOffset;

        // Update UI
        const options = this.optionsContainer.querySelectorAll('.quiz-option');
        options.forEach((opt, idx) => {
            opt.classList.toggle('selected', idx === optionIndex);
            const radio = opt.querySelector('input[type="radio"]');
            radio.checked = idx === optionIndex;
        });

        // Restore scroll position to prevent unwanted scrolling
        window.scrollTo(0, scrollPos);

        // Enable next button
        this.nextBtn.disabled = false;

        // Track event
        this.trackEvent('quiz_question_answered', `Question ${questionIndex + 1}`);
    }

    handlePrevious() {
        if (this.state.previousQuestion()) {
            this.renderQuestion();
        }
    }

    handleNext() {
        const hasNext = this.state.nextQuestion();
        if (hasNext) {
            this.renderQuestion();
        } else {
            this.showResults();
        }
    }

    updateProgress() {
        const questionNum = this.state.currentQuestion + 1;
        const progress = this.state.getProgress();

        this.currentQuestionEl.textContent = questionNum;
        this.progressPercentEl.textContent = progress;
        this.progressFill.style.width = `${progress}%`;
        this.progressFill.parentElement.setAttribute('aria-valuenow', progress);
    }

    updateNavigationButtons() {
        // Show/hide previous button
        if (this.state.currentQuestion > 0) {
            this.prevBtn.style.display = 'inline-block';
        } else {
            this.prevBtn.style.display = 'none';
        }

        // Update next button text
        if (this.state.currentQuestion === quizConfig.questions.length - 1) {
            this.nextBtn.textContent = 'Zobrazit výsledky →';
        } else {
            this.nextBtn.textContent = 'Další →';
        }

        // Enable/disable next button based on answer
        this.nextBtn.disabled = this.state.answers[this.state.currentQuestion] === null;
    }

    showResults() {
        const result = this.state.getResult();

        // Track completion
        this.trackEvent('quiz_completed', result.type);

        // Hide quiz section
        this.quizSection.style.display = 'none';

        // Show results section
        this.resultsSection.style.display = 'block';

        // Populate results
        this.resultsTitle.textContent = result.title;
        this.resultsTitle.style.color = result.color;
        if (Array.isArray(result.description)) {
            this.resultsDescription.replaceChildren(...result.description.map(text => {
                const p = document.createElement('p');
                p.textContent = text;
                return p;
            }));
        } else {
            this.resultsDescription.textContent = result.description;
        }

        // Populate recommendations
        this.recommendationsList.innerHTML = '';
        result.recommendations.slice(0, 3).forEach(rec => {
            const li = document.createElement('li');
            li.textContent = rec;
            this.recommendationsList.appendChild(li);
        });

        if (this.crisisHelp) {
            this.crisisHelp.hidden = result.showCrisis !== true;
        }

        if (this.resultsCta) {
            this.resultsCta.style.display = result.showCta === false ? 'none' : 'block';
        }

        // Populate CTA
        if (this.ctaHeading && result.cta) {
            this.ctaHeading.textContent = result.cta.heading;
        }
        if (this.ctaDescription && result.cta) {
            this.ctaDescription.textContent = result.cta.description;
        }
        if (this.ctaButton && result.cta) {
            this.ctaButton.textContent = result.cta.button;
        }

        // Clear saved progress
        this.state.clearProgress();

        // Move focus to the result for screen readers, then scroll to top
        this.resultsTitle.setAttribute('tabindex', '-1');
        this.resultsTitle.focus({ preventScroll: true });
        window.scrollTo({ top: 0, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
    }

    announceToScreenReader(message) {
        if (this.liveRegion) {
            this.liveRegion.textContent = message;
        }
    }

    trackEvent(action, label = '') {
        // Odpovědi ani výsledek kvízu se neposílají do reklamních systémů.
    }
}

// Social Sharing Functions
function shareQuiz(platform) {
    const url = window.location.href;
    const text = encodeURIComponent(quizConfig.shareText);

    let shareUrl = '';

    if (platform === 'facebook') {
        shareUrl = `https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(url)}`;
    } else if (platform === 'twitter') {
        shareUrl = `https://twitter.com/intent/tweet?url=${encodeURIComponent(url)}&text=${text}`;
    }

    if (shareUrl) {
        window.open(shareUrl, '_blank', 'width=600,height=600');
    }
}

function copyQuizLink() {
    const url = window.location.href;

    if (navigator.clipboard) {
        navigator.clipboard.writeText(url).then(() => {
            showShareMessage('Odkaz byl zkopírován!');
        }).catch(() => {
            fallbackCopyLink(url);
        });
    } else {
        fallbackCopyLink(url);
    }

}

function fallbackCopyLink(text) {
    const textarea = document.createElement('textarea');
    textarea.value = text;
    textarea.style.position = 'fixed';
    textarea.style.opacity = '0';
    document.body.appendChild(textarea);
    textarea.select();

    try {
        document.execCommand('copy');
        showShareMessage('Odkaz byl zkopírován!');
    } catch (err) {
        showShareMessage('Chyba při kopírování odkazu');
    }

    document.body.removeChild(textarea);
}

function showShareMessage(message) {
    const messageEl = document.getElementById('shareMessage');
    if (messageEl) {
        messageEl.textContent = message;
        messageEl.style.display = 'block';

        setTimeout(() => {
            messageEl.style.display = 'none';
        }, 3000);
    }
}

function restartQuiz() {
    if (confirm('Opravdu chcete začít test znovu? Vaše současné výsledky budou ztraceny.')) {
        // Clear state
        try {
            localStorage.removeItem(quizConfig.storageKey);
        } catch (e) {
            // The quiz can restart even when storage is unavailable.
        }

        // Reload page to start fresh
        window.location.reload();
    }
}

// Initialize Quiz when DOM is loaded
document.addEventListener('DOMContentLoaded', () => {
    const quiz = new QuizController();
});
