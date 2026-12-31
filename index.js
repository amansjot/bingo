$(function () {
    const $grid = $("#grid");
    const $toggle = $("#mode-toggle");
    const $titleInput = $("#board-title-input");
    const $boardTitle = $("#board-title");
    const $authorInput = $("#board-author-input");
    const $boardAuthor = $("#board-author");
    const $boardCanvas = $(".board-canvas");
    const $widthInput = $('input[name="board-width"]');
    const $heightInput = $('input[name="board-height"]');
    const $boardSection = $(".board-section");
    const $freeSquareInput = $("#free-square");
    const $boardManager = $("#board-manager");
    const $boardPicker = $("#board-picker");
    const $sharedBoardActions = $("#shared-board-actions");
    const $editSharedBoardButton = $("#edit-shared-board");
    const $createOwnBoardButton = $("#create-own-board");
    const $toast = $("#toast-alert");
    const appDialog = document.getElementById("app-dialog");
    const appDialogForm = document.getElementById("app-dialog-form");
    const appDialogTitle = document.getElementById("app-dialog-title");
    const appDialogMessage = document.getElementById("app-dialog-message");
    const appDialogMark = appDialog.querySelector(".app-dialog-mark");
    const appDialogInputWrap = document.getElementById("app-dialog-input-wrap");
    const appDialogInputLabel = document.getElementById("app-dialog-input-label");
    const appDialogInput = document.getElementById("app-dialog-input");
    const appDialogCancel = document.getElementById("app-dialog-cancel");
    const appDialogConfirm = document.getElementById("app-dialog-confirm");
    const bingoCelebrationDialog = document.getElementById("bingo-celebration");
    const $bingoCelebration = $(bingoCelebrationDialog);
    let bingoCelebrationSequence = 0;
    const toastQueue = [];
    const warnedToastKeys = new Set();
    let toastTimeout = 0;
    let isToastActive = false;
    const confettiCanvas = document.getElementById("confetti-canvas");
    const bingoAnnouncement = document.getElementById("bingo-announcement");
    const $shareImageButton = $("#share-board");

    function showNextToast() {
        if (isToastActive || !toastQueue.length) return;

        isToastActive = true;
        const { message, kind } = toastQueue.shift();
        $toast
            .attr({
                "data-kind": kind,
                role: kind === "error" ? "alert" : "status",
                "aria-live": kind === "error" ? "assertive" : "polite"
            })
            .text(message)
            .prop("hidden", false);

        window.requestAnimationFrame(() => {
            $toast.addClass("is-visible");
        });

        toastTimeout = window.setTimeout(() => {
            $toast.removeClass("is-visible");
            window.setTimeout(() => {
                $toast.prop("hidden", true);
                isToastActive = false;
                showNextToast();
            }, 200);
        }, 5000);
    }

    function showToast(message, kind = "success") {
        const alreadyQueued = toastQueue.some((toast) => toast.message === message) ||
            (isToastActive && $toast.text() === message);
        if (alreadyQueued) return;

        toastQueue.push({ message, kind });
        showNextToast();
    }

    function warnAndToast(logMessage, error, toastMessage, key = logMessage) {
        console.warn(logMessage, error);
        if (warnedToastKeys.has(key)) return;

        warnedToastKeys.add(key);
        showToast(toastMessage, "error");
    }

    function showAppDialog({
        title,
        message,
        confirmLabel = "Yes",
        cancelLabel = "No",
        inputLabel = "",
        inputValue = "",
        kind = "question"
    }) {
        const hasInput = Boolean(inputLabel);
        appDialogTitle.textContent = title;
        appDialogMessage.textContent = message;
        appDialogConfirm.textContent = confirmLabel;
        appDialogCancel.textContent = cancelLabel;
        appDialogInputWrap.hidden = !hasInput;
        appDialogInputLabel.textContent = inputLabel;
        appDialogInput.value = inputValue;
        appDialogInput.required = hasInput;
        appDialogInput.setCustomValidity("");
        appDialog.dataset.kind = kind;
        appDialogMark.textContent = kind === "danger" ? "!" : hasInput ? "+" : "?";

        return new Promise((resolve) => {
            appDialog.addEventListener("close", () => {
                resolve({
                    confirmed: appDialog.returnValue === "confirm",
                    value: appDialogInput.value
                });
            }, { once: true });

            appDialog.showModal();
            if (hasInput) {
                appDialogInput.focus();
                appDialogInput.select();
            } else {
                appDialogConfirm.focus();
            }
        });
    }

    appDialogInput.addEventListener("input", () => {
        appDialogInput.setCustomValidity("");
    });

    appDialogForm.addEventListener("submit", (event) => {
        if (event.submitter?.value !== "confirm" || appDialogInputWrap.hidden) return;
        if (appDialogInput.value.trim()) return;

        event.preventDefault();
        appDialogInput.setCustomValidity("Enter a board name to continue.");
        appDialogInput.reportValidity();
    });

    async function copyTextToClipboard(text) {
        if (navigator.clipboard?.writeText) {
            try {
                await navigator.clipboard.writeText(text);
                return;
            } catch (error) {
                // Try the local fallback when clipboard permissions are unavailable.
            }
        }

        const temporaryInput = document.createElement("textarea");
        temporaryInput.value = text;
        temporaryInput.setAttribute("readonly", "");
        temporaryInput.style.position = "fixed";
        temporaryInput.style.opacity = "0";
        document.body.append(temporaryInput);
        let copied = false;
        try {
            temporaryInput.select();
            copied = document.execCommand("copy");
        } finally {
            temporaryInput.remove();
        }
        if (!copied) throw new Error("Clipboard access is unavailable.");
    }

    let canShareImage = false;
    try {
        const testImage = new File([], "share-test.png", { type: "image/png" });
        canShareImage = typeof navigator.share === "function" &&
            typeof navigator.canShare === "function" &&
            navigator.canShare({ files: [testImage] });
    } catch (error) {
        canShareImage = false;
    }
    $shareImageButton.prop("hidden", !canShareImage);

    const modeStorageKey = "bingo-board-mode-v1";
    let mode = "editing";
    try {
        const savedMode = window.localStorage.getItem(modeStorageKey);
        if (savedMode === "editing" || savedMode === "playing") {
            mode = savedMode;
        }
    } catch (error) {
        warnAndToast(
            "Could not read the saved board mode:", error,
            "Your saved board mode couldn't be loaded.", "read-board-mode"
        );
    }
    let completedBingoLines = new Set();
    let confettiAnimationFrame = 0;
    let columns = Number($widthInput.filter(":checked").val()) || 5;
    let rows = Number($heightInput.filter(":checked").val()) || 5;
    let freeSquare = $freeSquareInput.prop("checked");
    const storageKey = "bingo-board-library-v1";
    const legacyStorageKey = "bingo-board-v1";
    const sidebarStorageKey = "bingo-sidebar-open-v1";
    const hasSharedBoardHash = /^#bingo=/.test(window.location.hash);
    const $sidebar = $("#sidebar");
    const $sidebarToggle = $("#sidebar-toggle");

    let sidebarOpen = !hasSharedBoardHash;
    try {
        const savedSidebarState = window.localStorage.getItem(sidebarStorageKey);
        if (!hasSharedBoardHash && savedSidebarState !== null) {
            sidebarOpen = savedSidebarState === "true";
        }
    } catch (error) {
        warnAndToast(
            "Could not read the saved sidebar state:", error,
            "Your saved sidebar preference couldn't be loaded.", "read-sidebar-state"
        );
    }

    function setSidebarOpen(isOpen, persist = true) {
        sidebarOpen = isOpen;
        document.body.classList.toggle("sidebar-collapsed", !sidebarOpen);
        $sidebar.prop("inert", !sidebarOpen);
        $sidebarToggle
            .attr("aria-expanded", String(sidebarOpen))
            .attr("aria-label", sidebarOpen ? "Hide sidebar" : "Show sidebar")
            .find("span").text(sidebarOpen ? "‹" : "›");

        if (persist) {
            try {
                window.localStorage.setItem(sidebarStorageKey, String(sidebarOpen));
            } catch (error) {
                warnAndToast(
                    "Could not save the sidebar state:", error,
                    "Your sidebar preference couldn't be saved.", "save-sidebar-state"
                );
            }
        }

        if (!isOpen) setMode("playing");
    }

    setSidebarOpen(sidebarOpen, !hasSharedBoardHash);

    function normalizeBoardData(board) {
        const validDimension = (value) =>
            Number.isInteger(value) && value >= 3 && value <= 6;

        if (
            !board ||
            board.version !== 1 ||
            !validDimension(board.width) ||
            !validDimension(board.height) ||
            !Array.isArray(board.cells) ||
            board.cells.length !== board.width * board.height
        ) {
            return null;
        }

        return {
            version: 1,
            title: typeof board.title === "string" ? board.title : "My 2027 Bingo Board",
            author: typeof board.author === "string" ? board.author : "",
            width: board.width,
            height: board.height,
            freeSquare: typeof board.freeSquare === "boolean" ? board.freeSquare : true,
            cells: board.cells.map((cell) => ({
                text: typeof cell?.text === "string" ? cell.text : "",
                complete: Boolean(cell?.complete)
            }))
        };
    }

    function createBoardId() {
        return typeof window.crypto?.randomUUID === "function"
            ? window.crypto.randomUUID()
            : `${Date.now()}-${Math.random().toString(36).slice(2)}`;
    }

    function encodeBoardForUrl(board) {
        const bytes = new TextEncoder().encode(JSON.stringify(board));
        let binary = "";

        bytes.forEach((byte) => {
            binary += String.fromCharCode(byte);
        });

        return window.btoa(binary)
            .replace(/\+/g, "-")
            .replace(/\//g, "_")
            .replace(/=+$/g, "");
    }

    function decodeBoardFromUrl(encodedBoard) {
        try {
            const base64 = encodedBoard
                .replace(/-/g, "+")
                .replace(/_/g, "/");
            const paddedBase64 = base64.padEnd(Math.ceil(base64.length / 4) * 4, "=");
            const binary = window.atob(paddedBase64);
            const bytes = Uint8Array.from(binary, (character) => character.charCodeAt(0));
            const normalized = normalizeBoardData(JSON.parse(new TextDecoder().decode(bytes)));

            if (!normalized) return null;

            const parsed = JSON.parse(new TextDecoder().decode(bytes));
            return {
                ...normalized,
                id: typeof parsed.id === "string" && parsed.id
                    ? parsed.id
                    : createBoardId()
            };
        } catch (error) {
            warnAndToast(
                "Could not read the Bingo board share link:", error,
                "Error loading this Bingo board. Your link may be invalid or incomplete.",
                "read-share-link"
            );
            return null;
        }
    }

    function getBoardFromShareUrl() {
        const match = window.location.hash.match(/^#bingo=([A-Za-z0-9_-]+)$/);
        return match ? decodeBoardFromUrl(match[1]) : null;
    }

    function createEmptyBoard(title = "My 2027 Bingo Board") {
        return {
            id: createBoardId(),
            version: 1,
            title,
            author: "",
            width: 5,
            height: 5,
            freeSquare: true,
            cells: Array.from({ length: 25 }, () => ({ text: "", complete: false }))
        };
    }

    function loadBoardLibrary() {
        try {
            const serializedBoard = window.localStorage.getItem(storageKey);
            if (serializedBoard) {
                const library = JSON.parse(serializedBoard);
                if (library?.version === 1 && Array.isArray(library.boards)) {
                    const boards = library.boards
                        .map((board) => {
                            const normalized = normalizeBoardData(board);
                            return normalized && typeof board.id === "string"
                                ? { ...normalized, id: board.id }
                                : null;
                        })
                        .filter(Boolean);
                    const activeBoardId = boards.some((board) => board.id === library.activeBoardId)
                        ? library.activeBoardId
                        : boards[0]?.id;

                    if (boards.length) {
                        return { version: 1, activeBoardId, boards };
                    }
                }
            }

            // Migrate the previous single-board localStorage format.
            const legacySerializedBoard = window.localStorage.getItem(legacyStorageKey);
            if (legacySerializedBoard) {
                const legacyBoard = normalizeBoardData(JSON.parse(legacySerializedBoard));
                if (legacyBoard) {
                    const migratedBoard = { ...legacyBoard, id: createBoardId() };
                    return {
                        version: 1,
                        activeBoardId: migratedBoard.id,
                        boards: [migratedBoard]
                    };
                }
            }
        } catch (error) {
            warnAndToast(
                "Could not load saved Bingo boards:", error,
                "Your saved boards couldn't be loaded. A new board was started.",
                "load-board-library"
            );
        }

        const initialBoard = createEmptyBoard();
        return { version: 1, activeBoardId: initialBoard.id, boards: [initialBoard] };
    }

    let boardLibrary = loadBoardLibrary();
    let activeBoardId = boardLibrary.activeBoardId;
    let transientSharedBoard = null;
    let sharedSidebarUnlocked = false;
    const linkedBoard = getBoardFromShareUrl();

    if (linkedBoard) {
        const matchingLocalBoard = boardLibrary.boards.find((board) => board.id === linkedBoard.id);
        if (matchingLocalBoard) {
            activeBoardId = matchingLocalBoard.id;
            boardLibrary.activeBoardId = activeBoardId;
        } else {
            transientSharedBoard = {
                ...linkedBoard,
                cells: linkedBoard.cells.map((cell) => ({ ...cell, complete: false }))
            };
            activeBoardId = linkedBoard.id;
        }
    }

    let savedBoard = transientSharedBoard ||
        boardLibrary.boards.find((board) => board.id === activeBoardId);
    if (!savedBoard) {
        savedBoard = createEmptyBoard();
        boardLibrary = { version: 1, activeBoardId: savedBoard.id, boards: [savedBoard] };
        activeBoardId = savedBoard.id;
    }

    if (savedBoard) {
        columns = savedBoard.width;
        rows = savedBoard.height;
        freeSquare = savedBoard.freeSquare;
        $widthInput.filter(`[value="${columns}"]`).prop("checked", true);
        $heightInput.filter(`[value="${rows}"]`).prop("checked", true);
        $titleInput.val(savedBoard.title);
        $boardTitle.text(savedBoard.title);
        $authorInput.val(savedBoard.author);
        $boardAuthor.text(savedBoard.author ? `by ${savedBoard.author}` : "")
            .prop("hidden", !savedBoard.author.trim());
        $freeSquareInput.prop("checked", freeSquare);
        document.title = savedBoard.title.trim() || "Bingo!";
    }

    function persistBoardLibrary() {
        try {
            window.localStorage.setItem(storageKey, JSON.stringify(boardLibrary));
            return true;
        } catch (error) {
            warnAndToast(
                "Could not save Bingo boards locally:", error,
                "Board changes couldn't be saved on this device.", "save-board-library"
            );
            return false;
        }
    }

    function refreshBoardPicker() {
        $boardPicker.empty();
        boardLibrary.boards.forEach((board) => {
            $("<option>", { value: board.id, text: board.title }).appendTo($boardPicker);
        });
        if (transientSharedBoard) {
            $("<option>", {
                value: transientSharedBoard.id,
                text: `${transientSharedBoard.title} (shared, not saved)`
            }).appendTo($boardPicker);
        }
        $boardPicker.val(activeBoardId);
        const isViewingLockedSharedBoard =
            transientSharedBoard?.id === activeBoardId && !sharedSidebarUnlocked;

        $sharedBoardActions.prop("hidden", !isViewingLockedSharedBoard);
        $sidebarToggle.prop("hidden", isViewingLockedSharedBoard);
        $("#delete-board").prop(
            "disabled",
            boardLibrary.boards.length < 2 ||
                transientSharedBoard?.id === activeBoardId
        );
    }

    function activateBoard(board) {
        if (linkedBoard && board.id !== linkedBoard.id && window.location.hash.startsWith("#bingo=")) {
            const url = new URL(window.location.href);
            url.hash = "";
            window.history.replaceState(window.history.state, "", url);
        }

        activeBoardId = board.id;
        const isTransientSharedBoard = transientSharedBoard?.id === board.id &&
            !boardLibrary.boards.some((item) => item.id === board.id);
        if (!isTransientSharedBoard) boardLibrary.activeBoardId = board.id;
        savedBoard = board;
        columns = board.width;
        rows = board.height;
        freeSquare = board.freeSquare;

        $widthInput.filter(`[value="${columns}"]`).prop("checked", true);
        $heightInput.filter(`[value="${rows}"]`).prop("checked", true);
        $freeSquareInput.prop("checked", freeSquare);
        $titleInput.val(board.title);
        $boardTitle.text(board.title);
        $authorInput.val(board.author);
        $boardAuthor.text(board.author ? `by ${board.author}` : "")
            .prop("hidden", !board.author.trim());
        document.title = board.title.trim() || "Bingo!";

        $grid.empty();
        buildGrid(board);
        refreshBoardPicker();
        return isTransientSharedBoard ? true : persistBoardLibrary();
    }

    refreshBoardPicker();
    persistBoardLibrary();

    function resizeGrid() {
        const canvas = $boardCanvas[0];
        if (!canvas) return;

        const cellSize = Math.min(
            canvas.clientWidth / columns,
            canvas.clientHeight / rows
        );

        $grid.css({
            width: `${cellSize * columns}px`,
            height: `${cellSize * rows}px`
        });
    }

    function updateCellMode($cell) {
        const $editor = $cell.find(".cell-editor");

        if (mode === "editing") {
            $editor.attr({
                contenteditable: "true",
                role: "textbox",
                "aria-multiline": "true"
            });
            $cell.removeAttr("contenteditable role tabindex aria-pressed aria-multiline");
        } else {
            $editor.attr("contenteditable", "false")
                .removeAttr("role aria-multiline");
            $cell.attr({
                role: "button",
                tabindex: "0",
                "aria-pressed": String($cell.hasClass("is-complete"))
            }).removeAttr("aria-multiline");
        }
    }

    function createCell(row, column, savedCell) {
        const classes = ["bingo-cell"];

        if (row === 0) classes.push("is-top-row");
        if (row === rows - 1) classes.push("is-bottom-row");
        if (column === 0) classes.push("is-first-column");
        if (column === columns - 1) classes.push("is-last-column");
        if (row === 0 && column === 0) classes.push("is-top-left");
        if (row === 0 && column === columns - 1) classes.push("is-top-right");
        if (row === rows - 1 && column === 0) classes.push("is-bottom-left");
        if (row === rows - 1 && column === columns - 1) classes.push("is-bottom-right");

        const $cell = $("<div>", {
            class: classes.join(" "),
            "aria-label": `Bingo square, row ${row + 1}, column ${column + 1}`
        });
        const $editor = $("<div>", {
            class: "cell-editor",
            "aria-label": `Bingo square, row ${row + 1}, column ${column + 1}`
        });

        if (savedCell) {
            $editor.text(savedCell.text);
            $cell.toggleClass("is-complete", savedCell.complete);
        }

        const isEmpty = $editor.text().trim() === "";
        if (isEmpty) $editor.html("<br>");
        $cell.toggleClass("is-empty", isEmpty);

        $editor.on("input", function () {
            const isEmpty = this.textContent.trim() === "";

            if (isEmpty) {
                this.innerHTML = "<br>";
            }

            $cell.toggleClass("is-empty", isEmpty);
            saveBoardData();
        });

        $cell.on("click", function (event) {
            if (mode === "editing") {
                const editor = $editor[0];
                if (document.activeElement === editor) return;
                if (event.target.closest(".cell-editor")) return;

                editor.focus();
                const editorRect = editor.getBoundingClientRect();
                const x = Math.max(editorRect.left, Math.min(event.clientX, editorRect.right));
                const y = Math.max(editorRect.top, Math.min(event.clientY, editorRect.bottom));
                let range = null;

                const caretPosition = document.caretPositionFromPoint?.(x, y);
                if (
                    caretPosition &&
                    (caretPosition.offsetNode === editor ||
                        editor.contains(caretPosition.offsetNode))
                ) {
                    range = document.createRange();
                    range.setStart(caretPosition.offsetNode, caretPosition.offset);
                } else {
                    const caretRange = document.caretRangeFromPoint?.(x, y);
                    if (
                        caretRange &&
                        (caretRange.startContainer === editor ||
                            editor.contains(caretRange.startContainer))
                    ) {
                        range = caretRange;
                    }
                }

                if (!range) {
                    range = document.createRange();
                    range.selectNodeContents(editor);
                    range.collapse(true);
                }

                const selection = window.getSelection();
                selection.removeAllRanges();
                selection.addRange(range);
                return;
            }

            if (mode !== "playing") return;

            const isComplete = !$(this).hasClass("is-complete");
            $(this)
                .toggleClass("is-complete", isComplete)
                .attr("aria-pressed", String(isComplete));
            saveBoardData();
            celebrateNewBingoLines();
        });

        $cell.on("keydown", function (event) {
            if (
                mode === "playing" &&
                (event.key === "Enter" || event.key === " ")
            ) {
                event.preventDefault();
                $(this).trigger("click");
            }
        });

        $editor.appendTo($cell);
        updateCellMode($cell);
        return $cell;
    }

    function buildGrid(boardData = null) {
        const savedCells = new Map();

        if (boardData) {
            boardData.cells.forEach((cell, index) => {
                const row = Math.floor(index / boardData.width);
                const column = index % boardData.width;
                savedCells.set(`${row},${column}`, cell);
            });
        } else {
            $grid.children(".bingo-cell").each(function (index) {
                const oldRow = Math.floor(index / columns);
                const oldColumn = index % columns;

                savedCells.set(`${oldRow},${oldColumn}`, {
                    text: this.querySelector(".cell-editor")?.textContent ?? this.textContent,
                    complete: $(this).hasClass("is-complete")
                });
            });

            if (!$grid.children(".bingo-cell").length && savedBoard) {
                savedBoard.cells.forEach((cell, index) => {
                    const row = Math.floor(index / savedBoard.width);
                    const column = index % savedBoard.width;
                    savedCells.set(`${row},${column}`, cell);
                });
            }
        }

        $grid.empty();
        $grid[0].style.setProperty("--cols", columns);
        $grid[0].style.setProperty("--rows", rows);

        for (let row = 0; row < rows; row++) {
            for (let column = 0; column < columns; column++) {
                const savedCell = savedCells.get(`${row},${column}`);
                createCell(row, column, savedCell).appendTo($grid);
            }
        }

        updateFreeSquare();
        resizeGrid();
        rememberCompletedBingoLines();
    }

    function getCompletedBingoLines() {
        const cells = $grid.children(".bingo-cell").toArray();
        const completedLines = new Map();
        const isMarked = (index) =>
            cells[index]?.classList.contains("is-complete") ||
            cells[index]?.classList.contains("is-free-square");
        const addIfComplete = (name, indexes) => {
            if (indexes.every(isMarked)) completedLines.set(name, indexes);
        };

        for (let row = 0; row < rows; row++) {
            addIfComplete(
                `row-${row}`,
                Array.from({ length: columns }, (_, column) => row * columns + column)
            );
        }

        for (let column = 0; column < columns; column++) {
            addIfComplete(
                `column-${column}`,
                Array.from({ length: rows }, (_, row) => row * columns + column)
            );
        }

        if (rows === columns) {
            addIfComplete(
                "diagonal-down",
                Array.from({ length: rows }, (_, index) => index * columns + index)
            );
            addIfComplete(
                "diagonal-up",
                Array.from({ length: rows }, (_, index) => index * columns + columns - index - 1)
            );
        }

        return completedLines;
    }

    function rememberCompletedBingoLines() {
        const lines = getCompletedBingoLines();
        completedBingoLines = new Set(lines.keys());
        updateBingoCellHighlights(lines);
    }

    function celebrateNewBingoLines() {
        const currentLines = getCompletedBingoLines();
        const hasNewLine = [...currentLines.keys()].some((line) => !completedBingoLines.has(line));
        completedBingoLines = new Set(currentLines.keys());
        updateBingoCellHighlights(currentLines);

        if (!hasNewLine) return;

        const sequence = ++bingoCelebrationSequence;
        launchConfetti().then(() => {
            if (sequence !== bingoCelebrationSequence) return;
            if (!bingoCelebrationDialog.open) {
                bingoCelebrationDialog.showModal();
                document.getElementById("close-bingo-celebration").focus();
            }
        });
        bingoAnnouncement.textContent = "";
        requestAnimationFrame(() => {
            bingoAnnouncement.textContent = "Congratulations! You got a bingo!";
        });
    }

    function updateBingoCellHighlights(lines) {
        const winningIndexes = new Set([...lines.values()].flat());
        $grid.children(".bingo-cell").each(function (index) {
            $(this).toggleClass("is-bingo-cell", winningIndexes.has(index));
        });
    }

    function launchConfetti() {
        return new Promise((resolve) => {
            if (confettiAnimationFrame) {
                cancelAnimationFrame(confettiAnimationFrame);
                confettiAnimationFrame = 0;
            }

            if (
                !confettiCanvas ||
                window.matchMedia("(prefers-reduced-motion: reduce)").matches
            ) {
                resolve();
                return;
            }

            const context = confettiCanvas.getContext("2d");
            if (!context) {
                resolve();
                return;
            }

            const width = window.innerWidth;
            const height = window.innerHeight;
            const scale = Math.min(window.devicePixelRatio || 1, 2);
            confettiCanvas.width = width * scale;
            confettiCanvas.height = height * scale;
            confettiCanvas.style.display = "block";
            context.setTransform(scale, 0, 0, scale, 0, 0);

            const colors = ["#ff6b8a", "#ffd166", "#7bdff2", "#b2f7a1", "#c8a2ff"];
            const createParticle = () => ({
                x: Math.random() * width,
                y: -Math.random() * height,
                vx: (Math.random() - 0.5) * 1.5,
                vy: 1 + Math.random() * 10,
                rotation: Math.random() * Math.PI,
                spin: (Math.random() - 0.5) * 0.08,
                size: 5 + Math.random() * 6,
                color: colors[Math.floor(Math.random() * colors.length)]
            });
            const particles = Array.from({ length: 500 }, createParticle);
            const startTime = performance.now();

            function animate(now) {
                context.clearRect(0, 0, width, height);

                particles.forEach((particle) => {
                    particle.x += particle.vx;
                    particle.y += particle.vy;
                    particle.vy += 0.08;
                    particle.rotation += particle.spin;

                    context.save();
                    context.translate(particle.x, particle.y);
                    context.rotate(particle.rotation);
                    context.fillStyle = particle.color;
                    context.fillRect(
                        -particle.size / 2,
                        -particle.size / 3,
                        particle.size,
                        particle.size * 0.65
                    );
                    context.restore();
                });

                const stillFalling = particles.some(
                    (particle) => particle.y < height + particle.size
                );

                if (stillFalling && now - startTime < 15000) {
                    confettiAnimationFrame = requestAnimationFrame(animate);
                } else {
                    context.clearRect(0, 0, width, height);
                    confettiCanvas.style.display = "none";
                    confettiAnimationFrame = 0;
                    resolve();
                }
            }

            confettiAnimationFrame = requestAnimationFrame(animate);
        });
    }

    function setMode(nextMode) {
        if (!sidebarOpen && nextMode === "editing") nextMode = "playing";
        mode = nextMode;

        try {
            window.localStorage.setItem(modeStorageKey, mode);
        } catch (error) {
            warnAndToast(
                "Could not save the board mode:", error,
                "Your board mode preference couldn't be saved.", "save-board-mode"
            );
        }

        $toggle.attr("data-mode", mode);
        $grid.attr("data-mode", mode);

        $toggle.find("button").each(function () {
            $(this).attr(
                "aria-pressed",
                String($(this).data("mode-choice") === mode)
            );
        });

        $("[data-mode-panel]").each(function () {
            $(this).prop("hidden", $(this).data("mode-panel") !== mode);
        });

        $grid.children(".bingo-cell").each(function () {
            updateCellMode($(this));
        });
    }

    const $shareButton = $("#share-board");

    function getBoardData() {
        return {
            version: 1,
            title: $titleInput.val().trim() || "My Bingo Board",
            author: $authorInput.val().trim(),
            width: columns,
            height: rows,
            freeSquare,
            cells: $grid.children(".bingo-cell").map(function () {
                const $cell = $(this);
                const $editor = $cell.find(".cell-editor");

                return {
                    text: ($editor.length ? $editor.text() : $cell.text()).trim(),
                    complete: $cell.hasClass("is-complete")
                };
            }).get()
        };
    }

    function createBoardShareUrl() {
        const board = { ...getBoardData(), id: activeBoardId };
        const url = new URL(window.location.href);
        url.hash = `bingo=${encodeBoardForUrl(board)}`;
        return url.toString();
    }

    $("#copy-board-link").on("click", async function () {
        const shareUrl = createBoardShareUrl();

        try {
            await copyTextToClipboard(shareUrl);
            showToast("Link copied. Anyone with the link can try out your board!");
        } catch (error) {
            warnAndToast(
                "Could not copy the board link:", error,
                "Couldn't copy the board link. Please try again.", "copy-board-link"
            );
        }
    });

    function saveBoardData() {
        const board = { ...getBoardData(), id: activeBoardId };
        const boardIndex = boardLibrary.boards.findIndex((item) => item.id === activeBoardId);

        if (boardIndex === -1) {
            if (transientSharedBoard?.id === activeBoardId) {
                transientSharedBoard = board;
            } else {
                boardLibrary.boards.push(board);
            }
        } else {
            boardLibrary.boards[boardIndex] = board;
        }

        savedBoard = board;
        refreshBoardPicker();
        if (boardIndex !== -1 || transientSharedBoard?.id !== activeBoardId) {
            persistBoardLibrary();
        }
    }

    function downloadFile(filename, content, type) {
        const url = URL.createObjectURL(new Blob([content], { type }));
        const link = document.createElement("a");

        link.href = url;
        link.download = filename;
        link.click();

        setTimeout(() => URL.revokeObjectURL(url), 1000);
    }

    function makeBoardSvg(board) {
        const cellSize = 160;
        const gridX = 0;
        const author = String(board.author || "").trim();
        const gridY = author ? 100 : 76;
        const width = board.width * cellSize;
        const height = board.height * cellSize;
        const escapeXml = (text) => String(text).replace(/[&<>"']/g, (char) => ({
            "&": "&amp;",
            "<": "&lt;",
            ">": "&gt;",
            '"': "&quot;",
            "'": "&apos;"
        })[char]);

        const cellMarkup = board.cells.map((cell, index) => {
            const row = Math.floor(index / board.width);
            const column = index % board.width;
            const x = gridX + column * cellSize;
            const y = gridY + row * cellSize;
            const fill = cell.complete ? "#4545a8" : "#0B0B42";
            const text = escapeXml(cell.text || "").slice(0, 100);

            return `
                <rect x="${x}" y="${y}" width="${cellSize}" height="${cellSize}"
                      fill="${fill}" stroke="#999" stroke-width="2"/>
                <text x="${x + cellSize / 2}" y="${y + cellSize / 2}"
                      fill="#fff" font-family="sans-serif" font-size="18"
                      text-anchor="middle" dominant-baseline="middle">
                    ${text}
                </text>`;
        }).join("");

        return `<svg xmlns="http://www.w3.org/2000/svg"
            width="${width}" height="${height + gridY}" viewBox="0 0 ${width} ${height + gridY}">
            <rect width="100%" height="100%" fill="#0B0B42"/>
            <text x="${width / 2}" y="44" fill="#fff" font-family="sans-serif"
                  font-size="28" font-weight="bold" text-anchor="middle">
                ${escapeXml(board.title)}
            </text>
                        ${author ? `<text x="${width / 2}" y="72" fill="#d0d0e8" font-family="sans-serif" font-size="16" font-style="italic" text-anchor="middle">by ${escapeXml(author)}</text>` : ""}
            ${cellMarkup}
        </svg>`;
    }

    function makeBoardPng(board) {
        const cellSize = 160;
        const padding = 32;
        const author = String(board.author || "").trim();
        const titleHeight = author ? 96 : 72;
        const width = board.width * cellSize + padding * 2;
        const height = board.height * cellSize + titleHeight + padding * 2;
        const scale = 2;
        const canvas = document.createElement("canvas");

        canvas.width = width * scale;
        canvas.height = height * scale;

        const context = canvas.getContext("2d");
        context.scale(scale, scale);
        context.fillStyle = "#0B0B42";
        context.fillRect(0, 0, width, height);

        context.fillStyle = "#ffffff";
        context.font = "bold 28px Geomini, sans-serif";
        context.textAlign = "center";
        context.textBaseline = "middle";
        context.fillText(board.title, width / 2, padding + titleHeight / 2);

        if (author) {
            context.fillStyle = "#d0d0e8";
            context.font = "italic 16px Geomini, sans-serif";
            context.fillText(`by ${author}`, width / 2, padding + 70);
        }

        const gridX = padding;
        const gridY = padding + titleHeight;
        const gridWidth = board.width * cellSize;
        const gridHeight = board.height * cellSize;

        // Clip the board to rounded outer corners.
        const radius = 24;
        context.beginPath();
        context.roundRect(gridX, gridY, gridWidth, gridHeight, radius);
        context.clip();

        board.cells.forEach((cell, index) => {
            const row = Math.floor(index / board.width);
            const column = index % board.width;
            const x = gridX + column * cellSize;
            const y = gridY + row * cellSize;

            context.fillStyle = cell.complete ? "#4545a8" : "#12124f";
            context.fillRect(x, y, cellSize, cellSize);

            context.fillStyle = "#ffffff";
            context.font = "18px Geomini, sans-serif";
            context.textAlign = "center";
            context.textBaseline = "middle";

            const words = String(cell.text || "").split(/\s+/);
            const lines = [];
            let line = "";

            for (const word of words) {
                const candidate = line ? `${line} ${word}` : word;

                if (context.measureText(candidate).width > cellSize - 24 && line) {
                    lines.push(line);
                    line = word;
                } else {
                    line = candidate;
                }
            }

            if (line) lines.push(line);

            const visibleLines = lines.slice(0, 5);
            const lineHeight = 24;
            const startY = y + cellSize / 2 -
                ((visibleLines.length - 1) * lineHeight) / 2;

            visibleLines.forEach((text, lineIndex) => {
                context.fillText(
                    text,
                    x + cellSize / 2,
                    startY + lineIndex * lineHeight,
                    cellSize - 20
                );
            });
        });

        context.restore();
        context.beginPath();
        context.roundRect(gridX, gridY, gridWidth, gridHeight, radius);
        context.strokeStyle = "#999999";
        context.lineWidth = 2;
        context.stroke();

        // Draw grid lines over the cell backgrounds.
        context.beginPath();
        context.strokeStyle = "#999999";
        context.lineWidth = 1;

        for (let column = 1; column < board.width; column++) {
            const x = gridX + column * cellSize;
            context.moveTo(x, gridY);
            context.lineTo(x, gridY + gridHeight);
        }

        for (let row = 1; row < board.height; row++) {
            const y = gridY + row * cellSize;
            context.moveTo(gridX, y);
            context.lineTo(gridX + gridWidth, y);
        }

        context.stroke();

        return new Promise((resolve, reject) => {
            canvas.toBlob((blob) => {
                if (blob) resolve(blob);
                else reject(new Error("Could not create PNG image."));
            }, "image/png");
        });
    }

    $shareButton.on("click", async function () {
        const section = $boardSection[0];
        const title = $titleInput.val().trim() || "My Bingo Board";

        if (!section || typeof window.html2canvas !== "function") {
            console.error("Image capture is unavailable. Check that html2canvas loaded.");
            return;
        }

        try {
            if (document.fonts?.ready) {
                await document.fonts.ready;
            }

            const rendered = await window.html2canvas(section, {
                backgroundColor: "#0B0B42",
                scale: 2,
                useCORS: true
            });

            const sectionRect = section.getBoundingClientRect();
            const titleRect = $boardTitle[0].getBoundingClientRect();
            const gridRect = $grid[0].getBoundingClientRect();
            const scale = rendered.width / sectionRect.width;
            const padding = 24;

            const left = Math.max(
                0,
                Math.floor((Math.min(titleRect.left, gridRect.left) -
                    sectionRect.left - padding) * scale)
            );
            const top = Math.max(
                0,
                Math.floor((Math.min(titleRect.top, gridRect.top) -
                    sectionRect.top - padding) * scale)
            );
            const right = Math.min(
                rendered.width,
                Math.ceil((Math.max(titleRect.right, gridRect.right) -
                    sectionRect.left + padding) * scale)
            );
            const bottom = Math.min(
                rendered.height,
                Math.ceil((Math.max(titleRect.bottom, gridRect.bottom) -
                    sectionRect.top + padding) * scale)
            );

            const image = document.createElement("canvas");
            image.width = right - left;
            image.height = bottom - top;

            const context = image.getContext("2d");
            context.drawImage(
                rendered,
                left, top, image.width, image.height,
                0, 0, image.width, image.height
            );

            const blob = await new Promise((resolve, reject) => {
                image.toBlob((result) => {
                    if (result) resolve(result);
                    else reject(new Error("Could not create PNG image."));
                }, "image/png");
            });

            const filename = `${title.replace(/[^\w-]+/g, "-") || "bingo-board"}.png`;
            const imageFile = new File([blob], filename, { type: "image/png" });

            if (!navigator.canShare({ files: [imageFile] })) return;
            await navigator.share({ files: [imageFile], title });
        } catch (error) {
            if (error.name === "AbortError") return;
            console.error("Could not save board image:", error);
        }
    });

    $("#close-bingo-celebration").on("click", function () {
        bingoCelebrationDialog.close();
    });

    $("#share-achievement").on("click", function () {
        const board = getBoardData();
        const title = board.title || "My Bingo Board";
        const shareUrl = createBoardShareUrl();

        if (canShareImage) {
            $shareImageButton.trigger("click");
            return;
        }

        if (typeof navigator.share === "function") {
            const shareRequest = navigator.share({
                title: `Bingo! ${title}`,
                text: `I just got Bingo on “${title}”!`,
                url: shareUrl
            });
            shareRequest.catch((error) => {
                if (error.name !== "AbortError") {
                    console.error("Could not share Bingo achievement:", error);
                    showToast("Couldn't share your achievement. Please try again.", "error");
                }
            });
            return;
        }

        makeBoardPng(board)
            .then((image) => {
                const filename = `${title.replace(/[^\w-]+/g, "-") || "bingo-board"}-achievement.png`;
                downloadFile(filename, image, "image/png");
                showToast("Achievement image downloaded. Share it with your friends!");
            })
            .catch((error) => {
                console.error("Could not create Bingo achievement image:", error);
                showToast("Couldn't prepare your achievement image. Please try again.", "error");
            });
    });

    $("#print-board").on("click", function () {
        window.print();
    });

    $("#export-board").on("click", function () {
        try {
            const board = getBoardData();
            const filename = `${board.title.replace(/[^\w-]+/g, "-") || "bingo-board"}.json`;
            downloadFile(filename, JSON.stringify(board, null, 2), "application/json");
        } catch (error) {
            console.error("Could not export Bingo board:", error);
            showToast("Couldn't export this board. Please try again.", "error");
        }
    });

    const $importFile = $("#import-board-file");

    $("#saved-import-board").on("click", function () {
        $importFile.trigger("click");
    });

    $importFile.on("change", async function () {
        const file = this.files?.[0];
        if (!file) return;

        try {
            const importedBoard = normalizeBoardData(JSON.parse(await file.text()));
            if (!importedBoard) {
                showToast("That file isn't a valid Bingo board backup.", "error");
                return;
            }

            const board = { ...importedBoard, id: createBoardId() };
            boardLibrary.boards.push(board);
            activateBoard(board);
            setMode("editing");
        } catch (error) {
            console.error("Could not import Bingo board:", error);
            showToast("Couldn't import that file. Please choose a valid Bingo backup.", "error");
        } finally {
            this.value = "";
        }
    });

    $titleInput.on("input", function () {
        const title = this.value.trim();

        $boardTitle.text(this.value);
        document.title = title || "Bingo!";
        saveBoardData();
    });

    $authorInput.on("input", function () {
        const author = this.value.trim();
        $boardAuthor.text(author ? `by ${author}` : "").prop("hidden", !author);
        saveBoardData();
    });

    // Set the tab title on initial page load too.
    document.title = $titleInput.val().trim() || "Bingo!";

    $widthInput.add($heightInput).on("change", function () {
        const previousColumns = columns;
        const savedCells = new Map();

        $grid.children(".bingo-cell").each(function (index) {
            const row = Math.floor(index / previousColumns);
            const column = index % previousColumns;

            savedCells.set(`${row},${column}`, {
                text: this.querySelector(".cell-editor")?.textContent ?? this.textContent,
                complete: $(this).hasClass("is-complete")
            });
        });

        columns = Number($widthInput.filter(":checked").val());
        rows = Number($heightInput.filter(":checked").val());

        $grid.empty();
        $grid[0].style.setProperty("--cols", columns);
        $grid[0].style.setProperty("--rows", rows);

        for (let row = 0; row < rows; row++) {
            for (let column = 0; column < columns; column++) {
                createCell(row, column, savedCells.get(`${row},${column}`))
                    .appendTo($grid);
            }
        }
        
        updateFreeSquare();
        resizeGrid();
        rememberCompletedBingoLines();
        saveBoardData();
    });

    $toggle.on("click", "button", function () {
        setMode($(this).data("mode-choice"));
    });

    $("#my-boards-button").on("click", function () {
        const isExpanded = $(this).attr("aria-expanded") === "true";
        $(this).attr("aria-expanded", String(!isExpanded));
        $boardManager.prop("hidden", isExpanded);
    });

    $sidebarToggle.on("click", function () {
        setSidebarOpen(!sidebarOpen);
    });

    $boardPicker.on("change", function () {
        const board = transientSharedBoard?.id === this.value
            ? transientSharedBoard
            : boardLibrary.boards.find((item) => item.id === this.value);
        if (board) activateBoard(board);
    });

    async function createNewBoard() {
        const result = await showAppDialog({
            title: "Create a new board",
            message: "Give your new Bingo board a name.",
            inputLabel: "Board name",
            inputValue: "My 2027 Bingo Board",
            confirmLabel: "Create",
            cancelLabel: "Cancel"
        });
        if (!result.confirmed) return;

        try {
            const board = createEmptyBoard(result.value.trim());
            boardLibrary.boards.push(board);
            sharedSidebarUnlocked = true;
            setSidebarOpen(true);
            activateBoard(board);
            setMode("editing");
        } catch (error) {
            console.error("Could not create a Bingo board:", error);
            showToast("Couldn't create a new board. Please try again.", "error");
        }
    }

    $editSharedBoardButton.on("click", function () {
        if (!transientSharedBoard || transientSharedBoard.id !== activeBoardId) return;

        sharedSidebarUnlocked = true;
        setSidebarOpen(true);
        setMode("editing");
        refreshBoardPicker();
    });

    $createOwnBoardButton.on("click", createNewBoard);

    $("#new-board").on("click", createNewBoard);

    $("#delete-board").on("click", async function () {
        if (boardLibrary.boards.length < 2) return;
        const board = boardLibrary.boards.find((item) => item.id === activeBoardId);
        if (!board) return;

        const result = await showAppDialog({
            title: "Delete this board?",
            message: `Are you sure you want to delete “${board.title}”? This cannot be undone.`,
            confirmLabel: "Yes, delete",
            cancelLabel: "No",
            kind: "danger"
        });
        if (!result.confirmed) return;

        boardLibrary.boards = boardLibrary.boards.filter((item) => item.id !== activeBoardId);
        activateBoard(boardLibrary.boards[0]);
    });

    function updateFreeSquare() {
        $grid.children(".bingo-cell").each(function (index) {
            const row = Math.floor(index / columns);
            const column = index % columns;
            const isCenter = row === Math.floor(rows / 2) &&
                             column === Math.floor(columns / 2);

            $(this).toggleClass("is-free-square", freeSquare && isCenter);
        });
    }

    $freeSquareInput.on("change", function () {
        freeSquare = this.checked;
        updateFreeSquare();
        resizeGrid();
        rememberCompletedBingoLines();
        saveBoardData();
    });

    $("#shuffle-board").on("click", function () {
        const cells = $grid.children(".bingo-cell").toArray();
        const shuffleableCells = cells.filter(
            (cell) => !cell.classList.contains("is-free-square")
        );

        const entries = shuffleableCells.map((cell) => ({
            text: (cell.querySelector(".cell-editor") || cell).textContent,
            complete: cell.classList.contains("is-complete")
        }));

        // Fisher–Yates shuffle
        for (let i = entries.length - 1; i > 0; i--) {
            const j = Math.floor(Math.random() * (i + 1));
            [entries[i], entries[j]] = [entries[j], entries[i]];
        }

        shuffleableCells.forEach((cell, index) => {
            const editor = cell.querySelector(".cell-editor") || cell;
            editor.textContent = entries[index].text;
            if (!entries[index].text.trim()) editor.innerHTML = "<br>";

            $(cell)
                .toggleClass("is-empty", editor.textContent.trim() === "")
                .toggleClass("is-complete", entries[index].complete);
        });
        rememberCompletedBingoLines();
            saveBoardData();
    });

    $("#clear-board").on("click", async function () {
        const result = await showAppDialog({
            title: "Clear this board?",
            message: "Are you sure you want to clear all text and completed squares from this board?",
            confirmLabel: "Yes, clear",
            cancelLabel: "No",
            kind: "danger"
        });
        if (!result.confirmed) return;

        $grid.children(".bingo-cell")
            .each(function () {
                const editor = this.querySelector(".cell-editor");
                if (editor) editor.innerHTML = "<br>";
            })
            .removeClass("is-complete")
            .addClass("is-empty")
            .removeAttr("aria-pressed");
        rememberCompletedBingoLines();
        saveBoardData();
    });

    buildGrid();
    setMode(mode);

    if ("ResizeObserver" in window) {
        new ResizeObserver(resizeGrid).observe($boardCanvas[0]);
    } else {
        $(window).on("resize", resizeGrid);
    }

    $(document).on("keydown", function (event) {
        if (event.key !== "Escape") return;

        const activeElement = document.activeElement;

        if ($grid[0]?.contains(activeElement)) {
            activeElement.blur();
        }
    })
});
