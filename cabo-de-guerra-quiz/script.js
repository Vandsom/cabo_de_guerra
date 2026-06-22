// 1. CHAVE DA API
// A chave agora é carregada de um arquivo `config.js` que NÃO deve ser commitado.
// Copie `config.example.js` para `config.js` e preencha sua chave real.
// O arquivo `config.js` já está listado no `.gitignore`.
const GEMINI_API_KEY = (typeof window !== 'undefined' && window.APP_CONFIG && window.APP_CONFIG.GEMINI_API_KEY)
    ? window.APP_CONFIG.GEMINI_API_KEY
    : null;

async function listarModelosDisponiveis() {
    const url = `https://generativelanguage.googleapis.com/v1beta/models?key=${GEMINI_API_KEY}`;

    console.log("Consultando o Google para ver quais modelos você tem acesso...");

    try {
        const response = await fetch(url);
        const data = await response.json();

        if (response.ok) {
            console.log("✅ SUCESSO! Estes são os modelos que sua chave pode usar:");
            // Isso vai listar todos os nomes corretos no console
            data.models.forEach(modelo => {
                console.log(`Nome: ${modelo.name} | Suporta generateContent? ${modelo.supportedGenerationMethods.includes('generateContent')}`);
            });
            console.log("Consulta feita! Veja a lista de modelos acima.");
        } else {
            console.error("❌ ERRO na consulta:", data);
        }
    } catch (erro) {
        console.error("❌ Falha na requisição:", erro);
    }
}

// Função disponível para depuração manual via console: listarModelosDisponiveis()
// (não é mais executada automaticamente ao carregar a página)

const availableAvatars = [
    { name: 'Steve Jobs', src: 'assets/jobs.png' },
    { name: 'Bill Gates', src: 'assets/gates.png' },
    { name: 'Ada Lovelace', src: 'assets/lovelace.png' },
    { name: 'Alan Turing', src: 'assets/turing.png' },
    { name: 'Grace Hopper', src: 'assets/hopper.png' },
    { name: 'Nikola Tesla', src: 'assets/tesla.png' },
    { name: 'M. Hamilton', src: 'assets/hamilton.png' },
    { name: 'T. Berners-Lee', emoji: '🌐' },
    { name: 'Albert Einstein', src: 'assets/albert.png' },
    { name: 'Marie Curie', src: 'assets/marie.png' },
    { name: 'charles Darwin', src: 'assets/charles.png' },
    { name: 'Carl Sagan', src: 'assets/carl.png' }
];
let blueAvatar = availableAvatars[0];
let redAvatar = availableAvatars[1];

function renderAvatarHTML(avatarObj) {
    if (avatarObj.src) {
        return `<img src="${avatarObj.src}" alt="${avatarObj.name}">`;
    } else {
        return `<span style="font-size: inherit;">${avatarObj.emoji}</span>`;
    }
}

let currentQuestionIndex = 0;
let availableQuestions = [];
let score = 0; // 0 é empate. Negativo = Azul ganha. Positivo = Vermelho ganha.
const WINNING_SCORE = 3; // Quantos pontos para vencer
const QUESTION_TIME_SECONDS = 20;
let currentTeam = 'blue'; // 'blue' ou 'red'
let questionTimerId = null;
let questionTimeRemaining = QUESTION_TIME_SECONDS;
let isResolvingAnswer = false;
let shouldStartAfterTopicChange = false;
const usedQuestionTextsByTopic = {};

let blueTotalWins = 0;
let redTotalWins = 0;

// Elementos do DOM
const screens = {
    home: document.getElementById('home-screen'),
    config: document.getElementById('config-screen'),
    avatar: document.getElementById('avatar-screen'),
    game: document.getElementById('game-screen'),
    end: document.getElementById('end-screen'),
    vs: document.getElementById('vs-screen')
};

const ropeContainer = document.getElementById('rope-container');
const questionText = document.getElementById('question-text');
const optionsContainer = document.getElementById('options-container');
const turnIndicator = document.querySelector('.turn-indicator');
const turnText = document.getElementById('turn-text');
const timerIndicator = document.querySelector('.timer-indicator');
const timerText = document.getElementById('timer-text');
const feedbackMessage = document.getElementById('feedback-message');
const winnerText = document.getElementById('winner-text');
const winnerAvatar = document.getElementById('winner-avatar');
const blueAvatarGrid = document.getElementById('blue-avatar-grid');
const redAvatarGrid = document.getElementById('red-avatar-grid');
const winsBlueText = document.getElementById('wins-blue');
const winsRedText = document.getElementById('wins-red');

const topicInput = document.getElementById('quiz-topic');
const levelSelect = document.getElementById('quiz-level');
const loadingContainer = document.getElementById('loading-container');
const btnStart = document.getElementById('btn-start');
const btnGoConfig = document.getElementById('btn-go-config');
const btnSaveConfig = document.getElementById('btn-save-config');
const btnQuit = document.getElementById('btn-quit');
const btnSameTopic = document.getElementById('btn-same-topic');
const btnChangeTopic = document.getElementById('btn-change-topic');
const btnRestart = document.getElementById('btn-restart');
const homeMarquee = document.getElementById('home-marquee');

// Inicialização
btnGoConfig.addEventListener('click', () => switchScreen('config'));
btnSaveConfig.addEventListener('click', () => {
    if (shouldStartAfterTopicChange) {
        shouldStartAfterTopicChange = false;
        startGame(btnSaveConfig);
        return;
    }

    switchScreen('avatar');
});
btnStart.addEventListener('click', () => startGame(btnStart));
btnSameTopic.addEventListener('click', () => startGame(btnSameTopic));
btnChangeTopic.addEventListener('click', () => {
    shouldStartAfterTopicChange = true;
    window.currentAIQuestions = null;
    switchScreen('config');
});
btnRestart.addEventListener('click', () => switchScreen('home'));
btnQuit.addEventListener('click', () => {
    const confirmar = confirm('Deseja mesmo encerrar a partida atual? O progresso da rodada será descartado.');
    if (confirmar) {
        // Restaura a visibilidade padrão das seções para o próximo jogo
        document.querySelector('.game-header').style.display = '';
        document.querySelector('.tug-of-war-arena').style.display = '';
        document.querySelector('.quiz-container').style.display = '';
        const arenaElement = document.querySelector('.tug-of-war-arena');
        if (arenaElement) {
            arenaElement.classList.remove('rope-slack-blue', 'rope-slack-red');
        }
        // Reseta o estado da partida
        score = 0;
        currentTeam = 'blue';
        currentQuestionIndex = 0;
        availableQuestions = [];
        clearQuestionTimer();
        isResolvingAnswer = false;
        if (ropeContainer) {
            ropeContainer.style.transform = 'translateX(0px)';
        }
        const blueChar = document.getElementById('character-blue');
        const redChar = document.getElementById('character-red');
        if (blueChar) blueChar.classList.remove('winning', 'losing', 'melting');
        if (redChar) redChar.classList.remove('winning', 'losing', 'melting');
        // Limpa o balão de provocação, se estiver visível
        document.querySelectorAll('.speech-bubble.active').forEach(b => b.classList.remove('active'));
        // Limpa a referência para que novas perguntas sejam geradas
        window.currentAIQuestions = null;
        // Reexibe a tela VS para a próxima partida
        document.getElementById('avatar-screen').style.display = '';
        switchScreen('avatar');
    }
});

initAvatarSelection();
initMarquee();
updateRopePosition();

function initMarquee() {
    availableAvatars.forEach(avatarObj => {
        const item = document.createElement('div');
        item.classList.add('marquee-item');
        item.innerHTML = renderAvatarHTML(avatarObj);
        homeMarquee.appendChild(item);
    });
}

function initAvatarSelection() {
    availableAvatars.forEach(avatarObj => {
        // Blue grid
        const blueBtn = document.createElement('button');
        blueBtn.classList.add('avatar-option');
        if (avatarObj === blueAvatar) blueBtn.classList.add('selected-blue');

        const avatarVisualBlue = document.createElement('div');
        avatarVisualBlue.classList.add('avatar-visual');
        avatarVisualBlue.innerHTML = renderAvatarHTML(avatarObj);
        blueBtn.appendChild(avatarVisualBlue);

        const labelBlue = document.createElement('span');
        labelBlue.classList.add('avatar-label');
        labelBlue.textContent = avatarObj.name;
        blueBtn.appendChild(labelBlue);

        blueBtn.addEventListener('click', () => {
            document.querySelectorAll('#blue-avatar-grid .avatar-option').forEach(b => b.classList.remove('selected-blue'));
            blueBtn.classList.add('selected-blue');
            blueAvatar = avatarObj;
        });
        blueAvatarGrid.appendChild(blueBtn);

        // Red grid
        const redBtn = document.createElement('button');
        redBtn.classList.add('avatar-option');
        if (avatarObj === redAvatar) redBtn.classList.add('selected-red');

        const avatarVisualRed = document.createElement('div');
        avatarVisualRed.classList.add('avatar-visual');
        avatarVisualRed.innerHTML = renderAvatarHTML(avatarObj);
        redBtn.appendChild(avatarVisualRed);

        const labelRed = document.createElement('span');
        labelRed.classList.add('avatar-label');
        labelRed.textContent = avatarObj.name;
        redBtn.appendChild(labelRed);

        redBtn.addEventListener('click', () => {
            document.querySelectorAll('#red-avatar-grid .avatar-option').forEach(b => b.classList.remove('selected-red'));
            redBtn.classList.add('selected-red');
            redAvatar = avatarObj;
        });
        redAvatarGrid.appendChild(redBtn);
    });
}

function switchScreen(screenName) {
    document.getElementById('avatar-screen').style.display = '';
    document.getElementById('vs-screen').style.display = screenName === 'vs' ? 'flex' : 'none';
    Object.values(screens).forEach(screen => screen.classList.remove('active'));
    screens[screenName].classList.add('active');
}

async function startGame(triggerButton = btnStart) {
    const topic = topicInput.value.trim();
    const level = levelSelect.value;
    const apiKey = GEMINI_API_KEY;
    const topicKey = getTopicKey(topic, level);
    const previousQuestions = usedQuestionTextsByTopic[topicKey] || [];

    if (!topic) {
        switchScreen('config');
        alert('Por favor, preencha o assunto para jogar.');
        return;
    }

    if (!apiKey) {
        alert("Erro: Chave de API não configurada.");
        return;
    }

    triggerButton.disabled = true;
    const originalButtonText = triggerButton.textContent;
    triggerButton.textContent = 'Gerando...';
    if (triggerButton === btnStart) {
        loadingContainer.classList.remove('hidden');
    }

    try {
        const questions = await fetchQuestionsFromAI(topic, level, apiKey, previousQuestions);
        if (!questions || questions.length === 0) {
            throw new Error("Nenhuma pergunta foi retornada pela IA.");
        }

        window.currentAIQuestions = questions;
        availableQuestions = [...questions];
        usedQuestionTextsByTopic[topicKey] = [
            ...previousQuestions,
            ...questions.map(question => question.question)
        ];
        score = 0;
        currentTeam = 'blue';
        const arenaElement = document.querySelector('.tug-of-war-arena');
        if (arenaElement) {
            arenaElement.classList.remove('rope-slack-blue', 'rope-slack-red');
        }

        // Atualiza os avatares na UI
        document.querySelector('.team-blue .avatar').innerHTML = renderAvatarHTML(blueAvatar);
        document.querySelector('.team-red .avatar').innerHTML = renderAvatarHTML(redAvatar);
        document.getElementById('character-blue').innerHTML = renderAvatarHTML(blueAvatar);
        document.getElementById('character-red').innerHTML = renderAvatarHTML(redAvatar);
        document.getElementById('character-blue').classList.remove('winning', 'losing', 'melting');
        document.getElementById('character-red').classList.remove('winning', 'losing', 'melting');

        updateRopePosition();
        updateTurnIndicator();
        iniciarSequenciaDeBatalha();

    } catch (error) {
        alert("Erro ao gerar perguntas: " + error.message);
    } finally {
        triggerButton.disabled = false;
        triggerButton.textContent = originalButtonText;
        loadingContainer.classList.add('hidden');
    }
}

function getTopicKey(topic, level) {
    return `${topic.trim().toLowerCase()}|${level}`;
}

// Adicione esta função no seu script.js
async function iniciarSequenciaDeBatalha() {
    // 1. Esconde a tela de avatares (onde o usuário clicou para começar)
    document.getElementById('avatar-screen').classList.remove('active');
    document.getElementById('avatar-screen').style.display = 'none';

    // 2. Prepara os avatares e nomes na tela VS
    document.getElementById('vs-avatar-blue').innerHTML = renderAvatarHTML(blueAvatar);
    document.getElementById('vs-avatar-red').innerHTML = renderAvatarHTML(redAvatar);
    document.getElementById('vs-name-blue').textContent = blueAvatar.name;
    document.getElementById('vs-name-red').textContent = redAvatar.name;

    // 3. Mostra a tela VS
    const vsScreen = document.getElementById('vs-screen');
    vsScreen.style.display = 'flex';
    vsScreen.classList.add('active');

    // 4. Aguarda 3.5 segundos (3500 milissegundos) para o "hype"
    await new Promise(resolve => setTimeout(resolve, 3500));

    // 5. Esconde a tela VS
    vsScreen.style.display = 'none';
    vsScreen.classList.remove('active');

    // 6. Mostra a arena do jogo e carrega a primeira pergunta
    // (Certifique-se de que isso ativa as divs da arena e do quiz no seu código)
    document.querySelector('.game-header').style.display = 'flex';
    document.querySelector('.tug-of-war-arena').style.display = 'flex';
    document.querySelector('.quiz-container').style.display = 'block';

    switchScreen('game');
    updateRopePosition();
    loadNextQuestion(); // Sua função que exibe a primeira pergunta gerada
}

async function fetchQuestionsFromAI(topic, level, apiKey, previousQuestions = []) {
    // ATUALIZADO: Usando o gemini-2.5-flash que apareceu na sua lista
    const url = `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent`;
    const repeatedQuestionsBlock = previousQuestions.length > 0
        ? `\nPerguntas que já foram usadas e NÃO podem se repetir:\n${previousQuestions.slice(-60).map(question => `- ${question}`).join('\n')}\n`
        : '';

    const promptText = `Você é um professor criando um quiz educacional.
Gere um lote de 15 perguntas INÉDITAS e de múltipla escolha sobre o tema "${topic}" para o nível "${level}".
${repeatedQuestionsBlock}
Regras estritas:
1. Nenhuma pergunta pode se repetir. Explore diferentes ângulos do tema.
2. Retorne APENAS um array JSON válido.
3. Não adicione textos, explicações, nem caracteres de formatação markdown.
4. Não repita nenhuma pergunta da lista de perguntas já usadas.
5. O formato deve ser exatamente este:
[
  {
    "question": "Texto da pergunta",
    "options": ["Opção 1", "Opção 2", "Opção 3", "Opção 4"],
    "correctAnswer": 0
  }
]`;

    const response = await fetch(url, {
        method: 'POST',
        headers: {
            'Content-Type': 'application/json',
            'x-goog-api-key': apiKey // Usando o cabeçalho seguro!
        },
        body: JSON.stringify({
            "contents": [{
                "parts": [{ "text": promptText }]
            }]
        })
    });

    if (!response.ok) {
        const errorData = await response.json();
        throw new Error(errorData.error?.message || "Erro na API: " + response.status);
    }

    const data = await response.json();
    let textResult = data.candidates[0].content.parts[0].text;

    // Limpeza de segurança para garantir que é um JSON puro
    textResult = textResult.replace(/```json/gi, '').replace(/```/g, '').trim();

    return JSON.parse(textResult);
}
function updateTurnIndicator() {
    if (currentTeam === 'blue') {
        turnIndicator.style.backgroundColor = '#eff6ff';
        turnIndicator.style.color = '#3b82f6';
        turnText.textContent = 'Turno da Equipe Azul';
    } else {
        turnIndicator.style.backgroundColor = '#fef2f2';
        turnIndicator.style.color = '#ef4444';
        turnText.textContent = 'Turno da Equipe Vermelha';
    }
}

function loadNextQuestion() {
    clearQuestionTimer();
    isResolvingAnswer = false;

    if (availableQuestions.length === 0) {
        // Se acabarem as perguntas e ninguém ganhou, reinicia as perguntas da IA ou o fallback
        availableQuestions = window.currentAIQuestions ? [...window.currentAIQuestions] : [...quizQuestions];
    }

    // Escolhe uma pergunta aleatória
    const randomIndex = Math.floor(Math.random() * availableQuestions.length);
    const question = availableQuestions[randomIndex];

    // Remove a pergunta escolhida do array de disponíveis
    availableQuestions.splice(randomIndex, 1);

    // Exibe a pergunta
    questionText.textContent = question.question;
    optionsContainer.innerHTML = '';

    const letters = ['A', 'B', 'C', 'D'];
    question.options.forEach((optionText, index) => {
        const btn = document.createElement('button');
        btn.classList.add('option-btn');

        const letterSpan = document.createElement('span');
        letterSpan.classList.add('option-letter');
        letterSpan.textContent = letters[index];

        const textSpan = document.createElement('span');
        textSpan.classList.add('option-text');
        textSpan.textContent = optionText;

        btn.appendChild(letterSpan);
        btn.appendChild(textSpan);
        btn.addEventListener('click', () => handleAnswer(index, question.correctAnswer, btn));
        optionsContainer.appendChild(btn);
    });

    feedbackMessage.classList.add('hidden');
    startQuestionTimer(question.correctAnswer);
}

function handleAnswer(selectedIndex, correctIndex, selectedBtn) {
    if (isResolvingAnswer) return;
    isResolvingAnswer = true;
    clearQuestionTimer();

    // Desabilita todos os botões
    const allBtns = document.querySelectorAll('.option-btn');
    allBtns.forEach(btn => btn.disabled = true);

    const isCorrect = selectedIndex === correctIndex;

    // Destaca a resposta correta
    allBtns[correctIndex].classList.add('correct');

    if (!isCorrect) {
        selectedBtn.classList.add('wrong');
        showFeedback(false);
        // Se errou, a equipe adversária puxa a corda!
        if (currentTeam === 'blue') {
            score++; // Vermelho puxa
            triggerPullAnimation('red');
        } else {
            score--; // Azul puxa
            triggerPullAnimation('blue');
        }
    } else {
        showFeedback(true);
        // Se acertou, a equipe atual puxa a corda
        if (currentTeam === 'blue') {
            score--; // Azul puxa
            triggerPullAnimation('blue');
        } else {
            score++; // Vermelho puxa
            triggerPullAnimation('red');
        }
    }

    updateRopePosition();

    // Aguarda um tempo para a animação e depois muda o turno ou encerra
    setTimeout(() => {
        checkWinCondition();
    }, 1500);
}

function handleTimeUp(correctIndex) {
    if (isResolvingAnswer) return;
    isResolvingAnswer = true;
    clearQuestionTimer();

    const allBtns = document.querySelectorAll('.option-btn');
    allBtns.forEach(btn => btn.disabled = true);
    if (allBtns[correctIndex]) {
        allBtns[correctIndex].classList.add('correct');
    }

    showFeedback('timeout');

    if (currentTeam === 'blue') {
        score++;
        triggerPullAnimation('red');
    } else {
        score--;
        triggerPullAnimation('blue');
    }

    updateRopePosition();

    setTimeout(() => {
        checkWinCondition();
    }, 1500);
}

function showFeedback(isCorrect) {
    if (isCorrect === 'timeout') {
        feedbackMessage.textContent = 'Tempo esgotado! Passa ou repassa: o adversário puxou!';
        feedbackMessage.className = 'feedback-wrong';
    } else {
        feedbackMessage.textContent = isCorrect ? 'Resposta Correta! Puxando...' : 'Resposta Incorreta! O adversário puxou!';
        feedbackMessage.className = isCorrect ? 'feedback-correct' : 'feedback-wrong';
    }
    feedbackMessage.classList.remove('hidden');
}

function startQuestionTimer(correctIndex) {
    questionTimeRemaining = QUESTION_TIME_SECONDS;
    updateTimerDisplay();

    questionTimerId = setInterval(() => {
        questionTimeRemaining--;
        updateTimerDisplay();

        if (questionTimeRemaining <= 0) {
            handleTimeUp(correctIndex);
        }
    }, 1000);
}

function clearQuestionTimer() {
    if (questionTimerId) {
        clearInterval(questionTimerId);
        questionTimerId = null;
    }
}

function updateTimerDisplay() {
    if (!timerText || !timerIndicator) return;

    timerText.textContent = String(Math.max(questionTimeRemaining, 0)).padStart(2, '0');
    timerIndicator.classList.toggle('warning', questionTimeRemaining <= 5);
}

function triggerPullAnimation(team) {
    const phrases = {
        blue: ["Toma essa!", "Azul no comando!", "Puxa com força!", "Já era!", "Fácil demais!", "Sente o poder!"],
        red: ["Sente o peso!", "Vermelho vence!", "Não vai dar!", "Segura essa!", "Tchauzinho!", "Imparável!"]
    };

    if (team === 'blue') {
        ropeContainer.classList.add('pulling-left');
        setTimeout(() => ropeContainer.classList.remove('pulling-left'), 500);
    } else {
        ropeContainer.classList.add('pulling-right');
        setTimeout(() => ropeContainer.classList.remove('pulling-right'), 500);
    }

    // Lógica do balão de provocação
    const charDiv = document.getElementById(`character-${team}`);

    // Reaproveita ou cria o balão
    let bubble = charDiv.querySelector('.speech-bubble');
    if (!bubble) {
        bubble = document.createElement('div');
        bubble.className = 'speech-bubble';
        charDiv.appendChild(bubble);
    }

    // Define a frase e mostra
    const teamPhrases = phrases[team];
    bubble.textContent = teamPhrases[Math.floor(Math.random() * teamPhrases.length)];
    bubble.classList.add('active');

    // Esconde após 1.5 segundos
    setTimeout(() => bubble.classList.remove('active'), 1500);
}

function updateRopePosition() {
    // A área de batalha agora é responsiva: medimos a largura da arena
    // e usamos uma fração dela como deslocamento máximo da corda.
    // Isso garante que a sensação de cabo de guerra funcione tanto em
    // telas pequenas quanto em monitores grandes.
    const arenaElement = document.querySelector('.tug-of-war-arena');
    const arenaWidth = arenaElement ? arenaElement.clientWidth : window.innerWidth;
    const ropeWidth = ropeContainer && ropeContainer.clientWidth ? ropeContainer.clientWidth : arenaWidth * 0.58;
    const blueChar = document.getElementById('character-blue');
    const redChar = document.getElementById('character-red');
    const characterWidth = blueChar ? blueChar.offsetWidth : 96;
    const blueInset = blueChar ? parseFloat(getComputedStyle(blueChar).left) || 0 : 10;
    const redInset = redChar ? parseFloat(getComputedStyle(redChar).right) || 0 : 10;
    const blueTargetOffset = Math.max((ropeWidth / 2) - blueInset - (characterWidth / 2), 0);
    const redTargetOffset = Math.max((ropeWidth / 2) - redInset - (characterWidth / 2), 0);

    // No ponto final, o avatar perdedor precisa encostar na marca vermelha central.
    const maxOffset = score < 0 ? redTargetOffset : blueTargetOffset;
    const offsetPerPoint = maxOffset / WINNING_SCORE;
    const translation = score * offsetPerPoint;

    ropeContainer.style.transform = `translateX(${translation}px)`;

    blueChar.classList.remove('winning', 'losing');
    redChar.classList.remove('winning', 'losing');

    if (score < 0) { // Azul puxando (ganhando)
        blueChar.classList.add('winning');
        redChar.classList.add('losing');
    } else if (score > 0) { // Vermelho puxando (ganhando)
        redChar.classList.add('winning');
        blueChar.classList.add('losing');
    }
}

function checkWinCondition() {
    // Adicione estas linhas DENTRO da sua função checkWinCondition(), antes dos 'if's
    const arenaElement = document.querySelector('.tug-of-war-arena');

    // Se a pontuação azul estiver quase no fim (ex: -2 de -3)
    if (score <= -(WINNING_SCORE - 1)) {
        arenaElement.classList.add('rope-slack-blue');
        arenaElement.classList.remove('rope-slack-red');
    }
    // Se a pontuação vermelha estiver quase no fim (ex: 2 de 3)
    else if (score >= (WINNING_SCORE - 1)) {
        arenaElement.classList.add('rope-slack-red');
        arenaElement.classList.remove('rope-slack-blue');
    }
    // Jogo empatado ou no meio, remove as sobras
    else {
        arenaElement.classList.remove('rope-slack-blue', 'rope-slack-red');
    }

    if (score <= -WINNING_SCORE) {
        endGame('blue', 'red');
    } else if (score >= WINNING_SCORE) {
        endGame('red', 'blue');
    } else {
        // Alterna o turno
        currentTeam = currentTeam === 'blue' ? 'red' : 'blue';
        updateTurnIndicator();
        loadNextQuestion();
    }
}

function endGame(winner, loser) {
    clearQuestionTimer();

    const loserChar = document.getElementById(`character-${loser}`);
    if (loserChar) {
        loserChar.classList.add('melting');
    }

    setTimeout(() => showWinnerScreen(winner), 950);
}

function showWinnerScreen(winner) {
    if (winner === 'blue') {
        blueTotalWins++;
        winsBlueText.textContent = `Vitórias: ${blueTotalWins}`;
        winnerText.textContent = 'A Equipe Azul Venceu!';
        winnerText.style.background = 'linear-gradient(90deg, #3b82f6, #60a5fa)';
        winnerText.style.webkitBackgroundClip = 'text';
        winnerAvatar.innerHTML = renderAvatarHTML(blueAvatar);
    } else {
        redTotalWins++;
        winsRedText.textContent = `Vitórias: ${redTotalWins}`;
        winnerText.textContent = 'A Equipe Vermelha Venceu!';
        winnerText.style.background = 'linear-gradient(90deg, #ef4444, #f87171)';
        winnerText.style.webkitBackgroundClip = 'text';
        winnerAvatar.innerHTML = renderAvatarHTML(redAvatar);
    }
    switchScreen('end');
}
