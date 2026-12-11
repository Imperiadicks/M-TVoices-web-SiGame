(() => {
    const byId = (id) => document.getElementById(id);
    const setHidden = (id, hidden) => byId(id)?.classList.toggle("hidden", hidden);
    const node = (tag, className = "", text) => {
        const element = document.createElement(tag);
        element.className = className;
        if (text != null) element.textContent = text;
        return element;
    };

    const questionTypes = {
        mashup: ["Мешап", "Mashup"],
        audio: ["Аудио", "Audio"],
        video: ["Видео", "Video"],
        image: ["Изображение", "Image"],
        text: ["Текст", "Text"],
        select: ["Выбор ответа", "Multiple choice"],
    };
    const specialTypes = {
        cat: ["Кот в мешке", "Secret question"],
        bet: ["Вопрос со ставкой", "Wager question"],
        auction: ["Аукцион", "Auction"],
        special: ["Секретный вопрос", "Special question"],
    };
    const languageIndex = () => Number(document.documentElement.lang === "en");
    const typeLabel = (type) => questionTypes[type]?.[languageIndex()];
    const specialLabel = (type) => specialTypes[type]?.[languageIndex()];
    const localized = (russian, english) => languageIndex() ? english : russian;

    function renderBoard(container, questions, { mode, select, banned = [] }) {
        const categories = new Map();
        for (const question of questions) {
            if (!categories.has(question.category)) categories.set(question.category, []);
            categories.get(question.category).push(question);
        }

        const board = mode === "host" ? node("div", "studio-grid") : document.createDocumentFragment();
        const sectionClass = { host: "category-block", tv: "tv-category", remote: "cat-block" }[mode];
        const headingClass = mode === "tv" ? "tv-cat-title" : "cat-title";
        const rowClass = { host: "cards-row", tv: "tv-cat-cards", remote: "q-row" }[mode];
        const cardClass = { host: "game-card", tv: "tv-card", remote: "q-card" }[mode];

        for (const [category, cards] of categories) {
            const section = node("section", sectionClass);
            const row = node("div", rowClass);
            for (const question of cards) {
                const card = node(select ? "button" : "div", cardClass);
                const isBanned = banned.includes(category);
                const special = specialLabel(question.specialType);
                card.classList.toggle("played", Boolean(question.played || isBanned));
                card.classList.toggle("special-card", Boolean(special) && !question.played && !isBanned);
                card.append(node("span", "question-value", question.score || 0));
                if (select) {
                    const caption = special || (question.type !== "text" && typeLabel(question.type));
                    if (caption) card.append(node("span", "question-format", caption));
                    card.type = "button";
                    card.disabled = isBanned;
                    card.addEventListener("click", () => select(question, categories.size));
                }
                row.append(card);
            }
            section.append(node("h2", headingClass, category), row);
            board.append(section);
        }
        container.replaceChildren(...(questions.length ? [board] : []));
    }

    function setPlaybackButton(button, playing) {
        const label = playing ? localized("Пауза", "Pause") : localized("Воспроизвести", "Play");
        button.dataset.playback = playing ? "pause" : "play";
        button.setAttribute("aria-label", label);
        button.title = label;
    }

    function bindPlaybackButton(button, media) {
        for (const event of ["play", "playing", "pause", "ended", "emptied"]) {
            media.addEventListener(event, () => setPlaybackButton(button, !media.paused && !media.ended));
        }
    }

    function createMediaPlayer(kind, source, id) {
        const frame = node("div", "inline-player");
        const media = node(kind, kind === "video" ? "inline-video" : "hidden");
        if (id) media.id = id;
        media.src = source;
        media.preload = "metadata";
        if (kind === "video") media.playsInline = true;

        const controls = node("div", "inline-controls");
        const play = node("button", "btn btn-sec playback-button");
        setPlaybackButton(play, false);
        bindPlaybackButton(play, media);
        play.addEventListener("click", () => {
            if (media.paused) media.play().catch(() => {});
            else media.pause();
        });

        const time = node("time", "time-display", "0:00");
        const seek = node("input", "media-seek");
        Object.assign(seek, { type: "range", min: 0, max: 0, step: 0.1, value: 0 });
        seek.setAttribute("aria-label", localized("Позиция воспроизведения", "Playback position"));
        const duration = node("time", "time-display", "0:00");
        const volume = node("input", "media-volume");
        Object.assign(volume, { type: "range", min: 0, max: 1, step: 0.05, value: 1 });
        volume.setAttribute("aria-label", localized("Громкость", "Volume"));
        volume.addEventListener("input", () => { media.volume = Number(volume.value); });
        const format = (seconds) => `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, "0")}`;
        seek.addEventListener("input", () => { media.currentTime = Number(seek.value); });
        media.addEventListener("loadedmetadata", () => {
            if (!Number.isFinite(media.duration)) return;
            seek.max = media.duration;
            duration.textContent = format(media.duration);
        });
        media.addEventListener("timeupdate", () => {
            seek.value = media.currentTime;
            time.textContent = format(media.currentTime);
        });
        controls.append(play, time, seek, duration, volume);
        if (kind === "video") {
            const fullscreen = node("button", "btn btn-ghost fullscreen-button");
            fullscreen.setAttribute("aria-label", localized("На весь экран", "Fullscreen"));
            fullscreen.addEventListener("click", () => media.requestFullscreen?.().catch(() => {}));
            controls.append(fullscreen);
        }
        frame.append(media, controls);
        return frame;
    }

    function updateAwardActions() {
        const hasSelection = Boolean(byId("award-players").querySelector("input:checked"));
        const actions = byId("award-actions");
        for (const button of actions.querySelectorAll("button")) {
            button.disabled = !hasSelection;
        }
        byId("award-full-btn").disabled = !hasSelection || actions.dataset.questionOpen === "false";
    }

    function renderAwardPlayers(players, questionOpen) {
        const list = byId("award-players");
        const rows = new Map(Array.from(list.children, row => [row.firstElementChild.value, row]));
        const playerIds = new Set(players.map(player => String(player.id)));

        for (const [id, row] of rows) {
            if (!playerIds.has(id)) row.remove();
        }

        players.forEach((player, index) => {
            const id = String(player.id);
            let row = rows.get(id);
            if (!row) {
                row = node("label", "award-player");
                const radio = node("input");
                Object.assign(radio, { type: "radio", name: "award-player", value: id });
                radio.addEventListener("change", updateAwardActions);
                row.append(radio, node("span", "award-player-name"), node("strong", "award-player-score"));
            }
            row.querySelector(".award-player-name").textContent = player.name;
            row.querySelector(".award-player-score").textContent = player.score;
            if (list.children[index] !== row) list.insertBefore(row, list.children[index] ?? null);
        });

        setHidden("award-no-players", players.length > 0);
        byId("award-actions").dataset.questionOpen = String(questionOpen);
        updateAwardActions();
    }

    const questionSources = new WeakMap();

    function pausePreviews() {
        document.querySelectorAll(".inline-player audio, .inline-player video").forEach(media => media.pause());
    }

    function renderHostQuestion(question, answerVisible, t) {
        const heading = byId("admin-question-type");
        const content = byId("admin-question-content");
        const answer = byId("admin-answer-content");
        const audio = question.type === "audio" || question.type === "mashup";
        setHidden("audio-controls", !audio);
        setHidden("video-controls", question.type !== "video" && !(answerVisible && question.answerVideoUrl));
        setHidden("question-controls", false);
        setHidden("mashup-preview", question.type !== "mashup");
        setHidden("show-question-btn", question.type === "mashup");
        setHidden("admin-answer-content", false);
        heading.textContent = typeLabel(question.type) || t("question_type_label").replace(/:$/, "");

        const status = byId("answer-stage-status");
        status.textContent = answerVisible ? t("studio_answer_public") : t("studio_answer_private");
        if (!answerVisible && status.dataset.live === "true") byId("answer-audio")?.pause();
        status.dataset.live = String(answerVisible);
        byId("show-answer-btn").setAttribute("aria-pressed", String(answerVisible));

        if (questionSources.get(content) === question) return;
        pausePreviews();
        questionSources.set(content, question);
        const prompt = question.question || (audio || question.type === "video"
            ? t("studio_play_prompt") : t("question_not_specified"));
        content.replaceChildren(node("p", "cue-copy", prompt));
        if (question.questionImageUrl) {
            const image = node("img", "cue-image");
            image.src = question.questionImageUrl;
            image.alt = "";
            content.append(image);
        }
        if (question.answerOptions?.length) {
            const options = node("ol", "answer-options-grid");
            for (const option of question.answerOptions) options.append(node("li", "answer-option", option));
            content.append(options);
        }
        if (!audio && question.questionAudioUrl) {
            content.append(createMediaPlayer("audio", question.questionAudioUrl));
        }
        if (question.type !== "video" && question.questionVideoUrl) {
            content.append(createMediaPlayer("video", question.questionVideoUrl));
        }

        const answerCopy = question.answer || (question.type === "mashup" && question.audioFileName);
        answer.replaceChildren();
        if (answerCopy) answer.append(node("p", "cue-copy", answerCopy));
        if (question.answerImageUrl) {
            const image = node("img", "cue-image");
            image.src = question.answerImageUrl;
            image.alt = "";
            answer.append(image);
        }
        if (question.answerAudioUrl) answer.append(createMediaPlayer("audio", question.answerAudioUrl, "answer-audio"));
        if (question.answerVideoUrl) answer.append(node("p", "cue-note", t("studio_answer_video")));
        if (!answer.childElementCount) answer.append(node("p", "cue-note", t("answer_not_specified")));
    }

    function renderSpecial(container, { type, name, description, score, action }, t) {
        questionSources.delete(container);
        const card = node("section", "special-stage");
        card.append(node("h2", "", name || specialLabel(type) || t("studio_special")));
        if (description) card.append(node("p", "special-rules", description));
        card.append(node("p", "special-value", `${score ?? 0} ${t("points")}`));
        if (action) {
            const reveal = node("button", "btn btn-main", t("studio_open_question"));
            reveal.id = "open-special-question-btn";
            reveal.addEventListener("click", action);
            card.append(reveal);
        }
        container.replaceChildren(card);
    }

    function renderFinal(container, questions, banned, translate, controls) {
        const layout = node("section", "final-stage");
        const list = node("div", "final-themes");
        layout.append(node("h2", "", translate("studio_final")), list);
        const remaining = questions.filter((question) => !banned.includes(question.category));
        if (controls && remaining.length > 1) layout.append(node("p", "cue-note", translate("studio_final_hint")));
        for (const question of questions) {
            const disabled = banned.includes(question.category);
            const item = node(controls ? "button" : "div", "final-theme", question.category);
            if (disabled) item.classList.add("is-banned");
            if (controls) {
                item.type = "button";
                item.disabled = disabled;
                if (!disabled && remaining.length === 1) {
                    item.classList.add("is-selected");
                    item.append(node("span", "", translate("studio_open_question")));
                    item.addEventListener("click", () => controls.play(question));
                } else {
                    item.addEventListener("click", () => controls.ban(question.category));
                }
            }
            list.append(item);
        }
        container.replaceChildren(layout);
    }

    function renderResults(container, players, t) {
        const sorted = players.slice().sort((first, second) => second.score - first.score);
        const list = node("ol", "results-list");
        let rank = 0;
        let prior;
        for (const player of sorted) {
            if (prior !== player.score) rank += 1;
            prior = player.score;
            const row = node("li", "results-entry");
            if (rank === 1) row.classList.add("results-leader");
            row.append(node("span", "results-rank", rank), node("span", "results-name", player.name),
                node("strong", "results-total", player.score));
            list.append(row);
        }
        container.replaceChildren(node("h2", "", t("winners_title")),
            sorted.length ? list : node("p", "cue-note", t("no_players_tv")));
    }

    function ask(message, { confirm = false, number } = {}) {
        const dialog = node("dialog", "modal-content studio-dialog");
        const form = node("form", "dialog-form");
        form.method = "dialog";
        const title = node("h2", "dialog-question", message);
        title.id = "studio-dialog-title";
        dialog.setAttribute("aria-labelledby", title.id);
        form.append(title);
        let input;
        if (typeof number === "number") {
            input = node("input", "player-input");
            Object.assign(input, { type: "number", value: number, step: 1, required: true });
            input.setAttribute("aria-label", localized("Баллы", "Points"));
            input.autofocus = true;
            form.append(input);
        }
        const actions = node("div", "dialog-actions");
        if (confirm) {
            const cancel = node("button", "btn btn-ghost", localized("Отмена", "Cancel"));
            cancel.value = "cancel";
            cancel.formNoValidate = true;
            if (!input) cancel.autofocus = true;
            actions.append(cancel);
        }
        const accept = node("button", "btn btn-main", localized("Подтвердить", "Confirm"));
        accept.value = "accept";
        if (!confirm) accept.textContent = localized("Понятно", "OK");
        actions.append(accept);
        form.append(actions);
        dialog.append(form);
        return new Promise(resolve => {
            dialog.addEventListener("close", () => {
                const accepted = dialog.returnValue === "accept";
                dialog.remove();
                resolve(input ? (accepted ? input.valueAsNumber : null) : accepted);
            }, { once: true });
            document.body.append(dialog);
            dialog.showModal();
        });
    }

    const cloudRemote = location.protocol === "https:" && location.hostname.endsWith(".github.io");

    function remotePeerId() {
        return Array.from(crypto.getRandomValues(new Uint8Array(16)), byte => byte.toString(16).padStart(2, "0")).join("");
    }

    function remotePeerOptions() {
        return cloudRemote ? { secure: true } : {
            host: location.hostname || "localhost",
            port: 9001,
            path: "/",
        };
    }

    window.MTVoicesUI = {
        cloudRemote, remotePeerId, remotePeerOptions,
        ask, bindPlaybackButton, byId, node, pausePreviews, renderAwardPlayers, renderBoard, renderFinal,
        renderHostQuestion, renderResults, renderSpecial, setHidden, specialLabel, typeLabel,
    };
})();
