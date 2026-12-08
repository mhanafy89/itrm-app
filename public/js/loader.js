(async function loadApplication() {
  const errorBox = document.getElementById("appLoadError");
  try {
    const includes = [...document.querySelectorAll("[data-include]")];
    await Promise.all(includes.map(async (host) => {
      const response = await fetch(host.dataset.include);
      if (!response.ok) throw new Error(`Could not load ${host.dataset.include} (${response.status}).`);
      host.outerHTML = await response.text();
    }));

    const scripts = [
      "/js/runtime.js",
      "/js/follow-up.js",
      "/js/calendar.js",
      "/js/stage-sla.js",
      "/js/ownership-workload.js",
      "/js/request-table.js",
      "/js/request-form.js",
      "/js/request-details.js",
      "/js/lookups-sla.js",
      "/js/table-tools.js",
      "/js/business-report.js",
      "/js/import.js",
      "/js/app-init.js",
    ];
    for (const src of scripts) {
      await new Promise((resolve, reject) => {
        const script = document.createElement("script");
        script.src = src;
        script.onload = resolve;
        script.onerror = () => reject(new Error(`Could not load ${src}.`));
        document.body.appendChild(script);
      });
    }
  } catch (error) {
    errorBox.textContent = `The application could not load: ${error.message}`;
    errorBox.classList.remove("hidden");
  }
})();
