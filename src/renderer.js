let currentTaskId = 0;

document.addEventListener("DOMContentLoaded", async () => {
    document.body.innerHTML = "";

    const container = document.createElement("div");
    container.className = "container";

    const header = document.createElement("div");
    header.className = "app-header";

    const brand = document.createElement("div");
    brand.className = "brand";
    const logo = document.createElement("img");
    logo.src = "logo.png";
    logo.className = "app-logo";
    const title = document.createElement("span");
    title.className = "app-title";
    title.textContent = "NX Downloader";
    brand.appendChild(logo);
    brand.appendChild(title);

    const controls = document.createElement("div");
    controls.className = "controls";
    const hostSelect = document.createElement("select");
    hostSelect.id = "host-select";
    const guideBtn = document.createElement("button");
    guideBtn.id = "guide-btn";
    guideBtn.className = "guide-btn";
    guideBtn.textContent = "How to Merge Multiple Files";
    controls.appendChild(hostSelect);
    controls.appendChild(guideBtn);
    const settingsBtn = document.createElement("button");
    settingsBtn.className = "guide-btn";
    settingsBtn.textContent = "Byparr settings";
    controls.appendChild(settingsBtn);

    header.appendChild(brand);
    header.appendChild(controls);

    const hero = document.createElement("div");
    hero.className = "hero";
    const form = document.createElement("form");
    form.id = "search-form";
    form.className = "search";
    const input = document.createElement("input");
    input.type = "text";
    input.id = "search-input";
    input.placeholder = "Insert a game title";
    const submit = document.createElement("button");
    submit.type = "submit";
    submit.textContent = "Search";
    form.appendChild(input);
    form.appendChild(submit);
    hero.appendChild(form);

    const guide = document.createElement("div");
    guide.id = "guide";
    guide.className = "guide";
    guide.innerHTML = `<div class="guide-title">Guide: How to Merge Multiple Files</div>
        <ol class="guide-list">
            <li>Download all parts from the same host</li>
            <li>Extract the files and insert them into a folder</li>
            <li>Rename them in numbers, like 00, 01, 02, 03...</li>
            <li>Download <a class="copy-link" style="color: #007bff;" href="https://github.com/dezem/SAK/releases" target="_blank">SKA tool</a></li>
            <li>Use XCI/NSP merge, in base of the version you choose</li>
            <li>Select the 00 file from the folder where you inserted the files.</li>
            <li>Click Merge</li>
            <li>The full NSP file will appear in the folder where you inserted the files!</li>
        </ol>`;

    const resultsContainer = document.createElement("div");
    resultsContainer.id = "results";

    container.appendChild(header);
    container.appendChild(hero);
    const settings = document.createElement("section");
    settings.className = "byparr-settings";
    settings.hidden = true;
    const endpointLabel = document.createElement("label");
    endpointLabel.textContent = "Byparr fallback URL (blank disables)";
    endpointLabel.htmlFor = "byparr-endpoint";
    const endpointInput = document.createElement("input");
    endpointInput.id = "byparr-endpoint";
    endpointInput.type = "url";
    endpointInput.placeholder = "http://localhost:8191";
    const save = document.createElement("button");
    save.textContent = "Save";
    const test = document.createElement("button");
    test.textContent = "Test connection";
    for (const button of [save, test]) button.className = "guide-btn";
    const settingsStatus = document.createElement("p");
    settingsStatus.setAttribute("role", "status");
    settings.append(endpointLabel, endpointInput, save, test, settingsStatus);
    container.appendChild(settings);
    settingsBtn.addEventListener("click", () => { settings.hidden = !settings.hidden; });
    const describeSettings = value => {
        endpointInput.value = value.endpoint;
        settingsStatus.textContent = value.endpoint ? "Enabled — direct requests first" : "Disabled — direct requests only";
    };
    save.addEventListener("click", async () => {
        try { describeSettings(await window.nx.saveSettings(endpointInput.value)); }
        catch (error) { settingsStatus.textContent = error.message; }
    });
    test.addEventListener("click", async () => {
        test.disabled = true;
        try {
            const value = await window.nx.ready();
            settingsStatus.textContent = "Connected — " + (value.browser?.active ? "browser busy" : "browser ready");
        } catch (error) { settingsStatus.textContent = error.message; }
        finally { test.disabled = false; }
    });
    const progress = document.createElement("div");
    progress.className = "byparr-progress";
    progress.setAttribute("role", "status");
    const progressText = document.createElement("span");
    const cancelBtn = document.createElement("button");
    cancelBtn.textContent = "Cancel";
    cancelBtn.className = "guide-btn";
    cancelBtn.hidden = true;
    progress.append(progressText, cancelBtn);
    container.appendChild(progress);
    const begin = () => {
        window.nx.cancel(currentTaskId);
        cancelBtn.hidden = false;
        progressText.textContent = "Working…";
        return ++currentTaskId;
    };
    const finish = id => {
        if (id !== currentTaskId) return;
        cancelBtn.hidden = true;
        progressText.textContent = "";
    };
    cancelBtn.addEventListener("click", () => {
        window.nx.cancel(currentTaskId);
        currentTaskId++;
        finish(currentTaskId);
        resultsContainer.textContent = "Cancelled.";
    });
    window.nx.onProgress(p => {
        if (p.id !== currentTaskId) return;
        progressText.textContent = p.transport === "direct" ? "Direct HTTP request…" :
            p.state === "queued" ? "Byparr queue: " + p.position + " / " + p.total :
            p.state === "active" ? "Byparr browser active…" : "Byparr fallback requested…";
    });
    container.appendChild(guide);
    container.appendChild(resultsContainer);
    document.body.appendChild(container);
    const toast = document.createElement("div");
    toast.id = "toast";
    toast.className = "toast";
    document.body.appendChild(toast);
    const notifyCopied = () => {
        toast.textContent = "Copied✅";
        toast.classList.add("show");
        setTimeout(() => toast.classList.remove("show"), 1200);
    };

    (await window.nx.providers()).forEach((host) => {
        const option = document.createElement("option");
        option.value = host;
        option.textContent = host;
        hostSelect.appendChild(option);
    });

    describeSettings(await window.nx.settings());

    hostSelect.addEventListener("change", () => { window.nx.cancel(currentTaskId); currentTaskId++; finish(currentTaskId); resultsContainer.textContent = ""; });

    guideBtn.addEventListener("click", (e) => {
        e.preventDefault();
        guide.classList.toggle("show");
        guide.style.display = guide.classList.contains("show") ? "block" : "none";
    });

    const skaLink = guide.querySelector("a.copy-link");
    if (skaLink) {
        skaLink.addEventListener("click", (e) => {
            e.preventDefault();
            window.nx.copy(skaLink.href).then(() => notifyCopied());
        });
    }

    form.addEventListener("submit", async (e) => {
        e.preventDefault();
        const query = input.value.trim();
        if (!query) return;
        const taskId = begin();
        const provider = hostSelect.value;
        resultsContainer.textContent = "Searching on " + provider + "…";

        try {
            const results = await window.nx.search(taskId, provider, query);
            if (taskId !== currentTaskId) return;
            if (!results.length) {
                resultsContainer.innerHTML = "<p>No results.</p>";
                return;
            }

            resultsContainer.innerHTML = "";

            results.slice(0, 8).forEach((game, index) => {
                const searchId = taskId;
                const card = document.createElement("div");
                card.className = "game-card";

                const img = document.createElement("img");
                img.src = game.img || "";
                img.alt = game.title;

                const title = document.createElement("p");
                title.textContent = game.title;

                card.appendChild(img);
                card.appendChild(title);
                if (taskId !== currentTaskId) return;
                resultsContainer.appendChild(card);

                card.addEventListener("click", async () => {
                    const taskId = begin();
                    resultsContainer.innerHTML = "";
                    try {

                        const headerWrapper = document.createElement("div");
                        headerWrapper.style.textAlign = "center";
                        headerWrapper.style.marginBottom = "40px";

                        const topTitle = document.createElement("h2");
                        topTitle.textContent = game.title;

                        const topImg = document.createElement("img");
                        topImg.src = game.img;
                        topImg.style.width = "250px";
                        topImg.style.borderRadius = "10px";
                        topImg.style.marginTop = "10px";

                        headerWrapper.appendChild(topTitle);
                        headerWrapper.appendChild(topImg);
                        resultsContainer.appendChild(headerWrapper);

                        const blocks = await window.nx.blocks(taskId, provider, searchId, index);
                        if (taskId !== currentTaskId) return;

                        if (!Object.keys(blocks).length) {
                            resultsContainer.innerHTML = "<p>No download links found.</p>";
                            return;
                        }

                        const blocksWrapper = document.createElement("div");
                        blocksWrapper.style.display = "grid";
                        blocksWrapper.style.gridTemplateColumns = "repeat(auto-fit, minmax(420px, 1fr))";
                        blocksWrapper.style.gap = "40px";
                        resultsContainer.appendChild(blocksWrapper);

                        for (const blockTitle in blocks) {
                            const blockDiv = document.createElement("div");
                            blockDiv.className = "block";

                            const blockTitleEl = document.createElement("div");
                            blockTitleEl.className = "block-title";
                            blockTitleEl.textContent = blockTitle;

                            blockDiv.appendChild(blockTitleEl);

                            blocks[blockTitle].forEach((l) => {
                                const item = document.createElement("div");
                                item.className = "link-item";

                                const link = document.createElement("a");
                                link.target = "_blank";
                                link.textContent = l.link;

                                const badge = document.createElement("span");
                                badge.className = "host-badge";
                                badge.textContent = l.host;

                                const copyBtn = document.createElement("span");
                                copyBtn.className = "host-badge";
                                copyBtn.textContent = "📋";
                                copyBtn.style.cursor = "pointer";

                                copyBtn.addEventListener("click", () => {
                                    window.nx.copy(l.link).then(() => notifyCopied());
                                });

                                item.appendChild(link);
                                item.appendChild(copyBtn);
                                item.appendChild(badge);

                                blockDiv.appendChild(item);
                            });
                            if (taskId !== currentTaskId) return;
                            blocksWrapper.appendChild(blockDiv);
                        }
                    } catch (err) {
                        if (taskId === currentTaskId) resultsContainer.textContent = err.message || "Error loading details.";
                    } finally { finish(taskId); }
                });
            });
        } catch (err) {
            if (taskId === currentTaskId) resultsContainer.textContent = err.message || "Error occurred while searching.";
        } finally { finish(taskId); }
    });
});
