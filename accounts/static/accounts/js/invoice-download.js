(function () {
    "use strict";

    function showDownloadToast(message, type) {
        let container = document.querySelector(".toast-container");

        if (!container) {
            container = document.createElement("div");
            container.className = "toast-container";
            document.body.appendChild(container);
        }

        const toast = document.createElement("div");
        toast.className = "toast-message toast-" + type;
        toast.setAttribute("role", type === "error" ? "alert" : "status");

        const icon = document.createElement("span");
        icon.className = "toast-icon";
        icon.textContent = type === "success" ? "✓" : "✕";

        const text = document.createElement("span");
        text.className = "toast-text";
        text.textContent = message;

        const close = document.createElement("button");
        close.className = "toast-close";
        close.type = "button";
        close.setAttribute("aria-label", "Close notification");
        close.textContent = "×";

        close.addEventListener("click", function () {
            toast.remove();
        });

        toast.append(icon, text, close);
        container.appendChild(toast);

        window.setTimeout(function () {
            toast.remove();
            if (container.childElementCount === 0) {
                container.remove();
            }
        }, 5000);
    }

    document.addEventListener("click", async function (event) {
        const link = event.target.closest(".js-invoice-pdf-download");

        if (!link) return;

        event.preventDefault();

        if (link.dataset.downloading === "true") return;

        const originalText = link.textContent;
        link.dataset.downloading = "true";
        link.setAttribute("aria-disabled", "true");
        link.style.pointerEvents = "none";
        link.style.opacity = "0.65";
        link.textContent = "Preparing PDF...";

        let objectUrl = null;

        try {
            const response = await fetch(link.href, {
                method: "GET",
                credentials: "same-origin",
                headers: {
                    "X-Requested-With": "XMLHttpRequest"
                }
            });

            const contentType = response.headers.get("Content-Type") || "";

            if (!response.ok || !contentType.toLowerCase().includes("application/pdf")) {
                throw new Error("PDF download request failed.");
            }

            const blob = await response.blob();

            if (!blob.size) {
                throw new Error("The generated PDF is empty.");
            }

            objectUrl = URL.createObjectURL(blob);

            const disposition = response.headers.get("Content-Disposition") || "";
            const filenameMatch = disposition.match(/filename\*?=(?:UTF-8''|["']?)([^;"']+)/i);

            let filename = filenameMatch
                ? decodeURIComponent(filenameMatch[1].replace(/["']/g, "").trim())
                : "invoice.pdf";

            if (!filename.toLowerCase().endsWith(".pdf")) {
                filename += ".pdf";
            }

            const downloadLink = document.createElement("a");
            downloadLink.href = objectUrl;
            downloadLink.download = filename;
            document.body.appendChild(downloadLink);
            downloadLink.click();
            downloadLink.remove();

            showDownloadToast("Invoice PDF download started successfully.", "success");
        } catch (error) {
            console.error("Invoice PDF download error:", error);
            showDownloadToast("Unable to download invoice PDF. Please try again.", "error");
        } finally {
            if (objectUrl) {
                window.setTimeout(function () {
                    URL.revokeObjectURL(objectUrl);
                }, 1000);
            }

            link.dataset.downloading = "false";
            link.removeAttribute("aria-disabled");
            link.style.pointerEvents = "";
            link.style.opacity = "";
            link.textContent = originalText;
        }
    });
})();
