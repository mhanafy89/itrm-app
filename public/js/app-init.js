function wireEvents() {
  configureDateFilterOptions();
  document.getElementById("newRequestBtn").addEventListener("click", () => openForm(null));
  document.getElementById("closeFormBtn").addEventListener("click", closeForm);
  document.getElementById("overlay").addEventListener("click", closeForm);
  document.getElementById("requestForm").addEventListener("submit", handleSubmit);
  document.getElementById("deleteBtn").addEventListener("click", handleDelete);

  document.querySelectorAll(".pipeline-date").forEach((el) => el.addEventListener("change", validatePipelineDatesClientSide));
  document.querySelectorAll(".btn-add").forEach((btn) => btn.addEventListener("click", () => handleAddLookup(btn.dataset.lookup)));
  Object.keys(FIELD_DEPENDENCIES).forEach((id) => {
    document.getElementById(id).addEventListener("change", () => syncFormFieldStates(true));
  });
  document.getElementById("stage_id").addEventListener("change", syncAutomaticBaFlags);
  document.getElementById("ba_required").addEventListener("change", syncAutomaticBaFlags);
  document.getElementById("brd_assigned").addEventListener("change", syncAutomaticBaFlags);
  document.getElementById("brd_signed").addEventListener("change", (e) => {
    const date = document.getElementById("brd_signed_date");
    if (!e.currentTarget.checked || date.value) return;
    const now = new Date();
    date.value = new Date(now.getTime() - now.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
  });

  document.getElementById("requestsBody").addEventListener("click", (e) => {
    if (e.target.closest(".row-select-checkbox")) return;
    const followBtn = e.target.closest(".row-follow");
    if (followBtn) {
      const id = Number(followBtn.dataset.id);
      toggleFollow(entityType(), id, !followBtn.classList.contains("following"));
      return;
    }
    const editBtn = e.target.closest(".row-edit");
    if (editBtn) {
      const record = activeData().find((r) => String(r.id) === editBtn.dataset.id);
      if (record) openForm(record);
      return;
    }
    const row = e.target.closest("tr[data-id]");
    if (row) {
      const request = activeData().find((r) => String(r.id) === row.dataset.id);
      if (request) {
        document.querySelectorAll("#requestsBody tr.row-highlighted").forEach((tr) => tr.classList.remove("row-highlighted"));
        row.classList.add("row-highlighted");
        openViewPanel(request);
      }
    }
  });

  document.getElementById("baBody").addEventListener("click", (e) => {
    const row = e.target.closest("tr[data-ba-id]");
    if (!row) return;
    const request = state.requests.find((r) => String(r.id) === row.dataset.baId);
    if (request) openViewPanel(request);
  });
  document.querySelector("#baTable thead").addEventListener("click", (e) => {
    const header = e.target.closest("th[data-ba-sort]");
    if (!header) return;
    const key = header.dataset.baSort;
    state.baSort = state.baSort.key === key
      ? { key, dir: state.baSort.dir === "asc" ? "desc" : "asc" }
      : { key, dir: "asc" };
    renderBaTable();
  });
  document.getElementById("baRegulatoryFilterBtn").addEventListener("click", (e) => {
    const active = e.currentTarget.classList.toggle("active");
    e.currentTarget.setAttribute("aria-pressed", String(active));
    renderBaTable();
  });
  document.getElementById("baBrdSignedFilterBtn").addEventListener("click", (e) => {
    const active = e.currentTarget.classList.toggle("active");
    e.currentTarget.setAttribute("aria-pressed", String(active));
    renderBaTable();
  });
  document.getElementById("baNoOwnerFilterBtn").addEventListener("click", (e) => {
    const active = e.currentTarget.classList.toggle("active");
    e.currentTarget.setAttribute("aria-pressed", String(active));
    renderBaTable();
  });

  document.getElementById("requestsBody").addEventListener("change", (e) => {
    const checkbox = e.target.closest(".row-select-checkbox");
    if (!checkbox) return;
    const id = Number(checkbox.dataset.id);
    if (checkbox.checked) state.selectedIds.add(id);
    else state.selectedIds.delete(id);
    updateBulkActionsBar();
    syncSelectAllCheckbox(applySorting(applyFilters(activeData())));
  });

  document.querySelector("#requestsTable thead").addEventListener("change", (e) => {
    if (e.target.id !== "selectAllCheckbox") return;
    const rows = applySorting(applyFilters(activeData()));
    if (e.target.checked) rows.forEach((r) => state.selectedIds.add(r.id));
    else rows.forEach((r) => state.selectedIds.delete(r.id));
    renderTable();
  });

  document.getElementById("bulkEditBtn").addEventListener("click", openBulkEditModal);
  document.getElementById("bulkClearBtn").addEventListener("click", clearSelection);
  document.getElementById("bulkEmailBtn").addEventListener("click", openEmailModal);
  document.getElementById("closeEmailBtn").addEventListener("click", closeEmailModal);
  document.getElementById("emailOverlay").addEventListener("click", closeEmailModal);
  document.getElementById("emailCancelBtn").addEventListener("click", closeEmailModal);
  document.getElementById("emailOpenBtn").addEventListener("click", handleEmailOpenInOutlook);
  document.getElementById("emailCopyBtn").addEventListener("click", handleEmailCopyTable);
  document.getElementById("closeBulkEditBtn").addEventListener("click", closeBulkEditModal);
  document.getElementById("bulkEditOverlay").addEventListener("click", closeBulkEditModal);
  document.getElementById("bulkEditCancelBtn").addEventListener("click", closeBulkEditModal);
  document.getElementById("bulkEditApplyBtn").addEventListener("click", handleBulkEditApply);

  document.getElementById("searchInput").addEventListener("input", () => { updateClearFiltersBtn(); renderTable(); });
  for (const id of ["dateFieldFilter", "dateFromFilter", "dateToFilter"]) {
    document.getElementById(id).addEventListener("change", () => {
      updateDateFilterControls();
      updateClearFiltersBtn();
      renderTable();
    });
  }
  document.getElementById("clearFiltersBtn").addEventListener("click", clearFilters);
  document.getElementById("viewToggle").addEventListener("click", (e) => {
    const btn = e.target.closest(".view-toggle-btn");
    if (!btn || btn.dataset.view === state.viewMode) return;
    state.viewMode = btn.dataset.view;
    state.selectedIds.clear();
    renderTable();
  });
  document.getElementById("staleFilterBtn").addEventListener("click", (e) => {
    e.currentTarget.classList.toggle("active");
    updateClearFiltersBtn();
    renderTable();
  });
  document.getElementById("flagFiltersSection").addEventListener("click", (e) => {
    const btn = e.target.closest(".filter-flag-btn");
    if (!btn) return;
    btn.classList.toggle("active");
    updateClearFiltersBtn();
    renderTable();
  });

  // Saved filters
  document.getElementById("savedFiltersTrigger").addEventListener("click", (e) => {
    e.stopPropagation();
    const dd = document.getElementById("savedFiltersDropdown");
    if (dd.classList.contains("hidden")) { renderSavedFiltersList(); dd.classList.remove("hidden"); }
    else dd.classList.add("hidden");
  });
  document.getElementById("savedFiltersDropdown").addEventListener("click", (e) => e.stopPropagation());
  document.getElementById("saveFilterBtn").addEventListener("click", () => saveCurrentFilter(document.getElementById("savedFilterName").value));
  document.getElementById("savedFilterName").addEventListener("keydown", (e) => {
    if (e.key === "Enter") saveCurrentFilter(document.getElementById("savedFilterName").value);
  });
  document.getElementById("savedFiltersList").addEventListener("click", (e) => {
    const applyBtn = e.target.closest(".saved-filter-apply");
    const delBtn = e.target.closest(".saved-filter-delete");
    if (applyBtn) {
      const entry = loadSavedFilters()[Number(applyBtn.dataset.index)];
      if (entry) { applyFilterState(entry.state); document.getElementById("savedFiltersDropdown").classList.add("hidden"); }
    } else if (delBtn) {
      deleteSavedFilter(Number(delBtn.dataset.index));
    }
  });

  document.querySelectorAll(".multi-select-trigger").forEach((trigger) => {
    trigger.addEventListener("click", (e) => {
      e.stopPropagation();
      const dropdown = trigger.nextElementSibling;
      const isOpen = !dropdown.classList.contains("hidden");
      document.querySelectorAll(".multi-select-dropdown").forEach((d) => d.classList.add("hidden"));
      if (!isOpen) {
        dropdown.classList.remove("hidden");
        const s = dropdown.querySelector(".multi-select-search");
        if (s) { resetDropdownSearch(trigger.closest(".multi-select").id); s.focus(); }
      }
    });
  });
  document.addEventListener("click", () => {
    document.querySelectorAll(".multi-select-dropdown").forEach((d) => d.classList.add("hidden"));
    document.querySelectorAll(".form-combo-dropdown").forEach((d) => d.classList.add("hidden"));
    document.getElementById("colConfigDropdown").classList.add("hidden");
    document.getElementById("densityDropdown").classList.add("hidden");
    document.getElementById("exportDropdown").classList.add("hidden");
    document.getElementById("savedFiltersDropdown").classList.add("hidden");
  });
  document.querySelectorAll(".multi-select-dropdown").forEach((dropdown) => {
    dropdown.addEventListener("click", (e) => {
      e.stopPropagation();
      const actionBtn = e.target.closest(".ms-action");
      if (!actionBtn) return;
      e.preventDefault(); // stop the enclosing <label> from also toggling its checkbox
      const id = dropdown.closest(".multi-select").id;
      const value = actionBtn.closest(".multi-select-option").querySelector("input[type=checkbox]").value;
      if (actionBtn.dataset.action === "only") setMultiSelectOnly(id, value);
      else setMultiSelectExclude(id, value);
      updateMultiSelectTrigger(id);
      updateClearFiltersBtn();
      renderFilterResults();
    });
    dropdown.addEventListener("input", (e) => {
      if (e.target.matches(".multi-select-search")) {
        const term = e.target.value.toLowerCase();
        dropdown.querySelectorAll(".multi-select-option").forEach((opt) => {
          const label = opt.querySelector(".multi-select-option-label").textContent.toLowerCase();
          opt.style.display = label.includes(term) ? "" : "none";
        });
      }
    });
    dropdown.addEventListener("change", (e) => {
      if (e.target.matches("input[type=checkbox]")) {
        const msEl = dropdown.closest(".multi-select");
        updateMultiSelectTrigger(msEl.id);
        if (!msEl.classList.contains("form-multi-select")) {
          updateClearFiltersBtn();
          renderFilterResults();
        }
      }
    });
  });

  // Form combo dropdowns (searchable selects for BU, Requester, Tech Owner)
  document.querySelectorAll(".form-combo").forEach((combo) => {
    const input = combo.querySelector(".form-combo-input");
    const dropdown = combo.querySelector(".form-combo-dropdown");
    const hidden = combo.querySelector(".form-combo-value");

    combo.addEventListener("click", (e) => e.stopPropagation());

    input.addEventListener("focus", () => {
      input.select();
      dropdown.querySelectorAll(".form-combo-option").forEach((o) => (o.style.display = ""));
      dropdown.classList.remove("hidden");
    });

    input.addEventListener("input", () => {
      const term = input.value.toLowerCase();
      dropdown.querySelectorAll(".form-combo-option").forEach((opt) => {
        opt.style.display = !opt.dataset.value || opt.textContent.toLowerCase().includes(term) ? "" : "none";
      });
      dropdown.classList.remove("hidden");
    });

    dropdown.addEventListener("mousedown", (e) => {
      e.preventDefault(); // keep focus on input so blur fires after we set value
      const opt = e.target.closest(".form-combo-option");
      if (!opt) return;
      hidden.value = opt.dataset.value;
      input.value = opt.dataset.value ? opt.textContent : "";
      if (hidden.id === "ba_owner_id") syncAutomaticBaFlags();
      dropdown.classList.add("hidden");
      dropdown.querySelectorAll(".form-combo-option").forEach((o) => (o.style.display = ""));
    });

    input.addEventListener("blur", () => {
      setTimeout(() => {
        dropdown.classList.add("hidden");
        dropdown.querySelectorAll(".form-combo-option").forEach((o) => (o.style.display = ""));
        const match = [...dropdown.querySelectorAll(".form-combo-option")].find((o) => o.dataset.value === hidden.value);
        input.value = match && hidden.value ? match.textContent : "";
      }, 150);
    });
  });

  // Form panel comments
  document.getElementById("addCommentBtn").addEventListener("click", () => {
    if (state.editingId) handleAddComment(state.editingId, "form");
  });
  document.getElementById("newCommentText").addEventListener("keydown", (e) => {
    if (e.key === "Enter" && (e.ctrlKey || e.metaKey) && state.editingId) handleAddComment(state.editingId, "form");
  });

  // View panel
  document.getElementById("viewEditBtn").addEventListener("click", () => {
    const record = activeData().find((r) => r.id === state.viewingId);
    const context = state.contextType;
    closeViewPanel();
    state.contextType = context;
    if (record) openForm(record);
    else state.contextType = null;
  });
  document.getElementById("viewFollowBtn").addEventListener("click", (e) => {
    const type = entityType();
    toggleFollow(type, state.viewingId, !e.currentTarget.classList.contains("following"));
  });
  document.getElementById("formFollowBtn").addEventListener("click", (e) => {
    const type = entityType();
    toggleFollow(type, state.editingId, !e.currentTarget.classList.contains("following"));
  });
  document.getElementById("closeViewBtn").addEventListener("click", closeViewPanel);
  document.getElementById("viewOverlay").addEventListener("click", closeViewPanel);

  // Export
  document.getElementById("exportTrigger").addEventListener("click", (e) => {
    e.stopPropagation();
    document.getElementById("exportDropdown").classList.toggle("hidden");
  });
  document.getElementById("exportDropdown").addEventListener("click", (e) => {
    e.stopPropagation();
    const btn = e.target.closest(".export-option");
    if (btn) handleExport(btn.dataset.mode);
  });
  document.getElementById("copyTableBtn").addEventListener("click", (e) => {
    e.stopPropagation();
    document.getElementById("copyDropdown").classList.toggle("hidden");
  });
  document.getElementById("copyDropdown").addEventListener("click", (e) => {
    e.stopPropagation();
    const btn = e.target.closest(".copy-option");
    if (btn) {
      document.getElementById("copyDropdown").classList.add("hidden");
      handleCopyDisplayedTable(btn.dataset.mode);
    }
  });

  // Table header sort
  document.querySelector("#requestsTable thead").addEventListener("click", (e) => {
    const th = e.target.closest("th[data-sort-key]");
    if (!th) return;
    const key = th.dataset.sortKey;
    state.sort.dir = state.sort.key === key && state.sort.dir === "asc" ? "desc" : "asc";
    state.sort.key = key;
    renderTableHeader();
    renderTable();
  });

  // Row density
  document.getElementById("densityTrigger").addEventListener("click", (e) => {
    e.stopPropagation();
    document.getElementById("densityDropdown").classList.toggle("hidden");
  });
  document.getElementById("densityDropdown").addEventListener("click", (e) => {
    e.stopPropagation();
    if (e.target.matches('input[name="density"]')) {
      applyDensity(e.target.value);
      document.getElementById("densityDropdown").classList.add("hidden");
    }
  });

  // Column config
  document.getElementById("colConfigTrigger").addEventListener("click", (e) => {
    e.stopPropagation();
    document.getElementById("colConfigDropdown").classList.toggle("hidden");
  });
  document.getElementById("colConfigDropdown").addEventListener("click", (e) => e.stopPropagation());
  document.getElementById("colConfigDropdown").addEventListener("change", (e) => {
    if (!e.target.matches("input[type=checkbox]")) return;
    if (e.target.checked) state.visibleCols.add(e.target.value);
    else state.visibleCols.delete(e.target.value);
    saveColumnPrefs();
    renderTableHeader();
    renderTable();
  });

  // Screen tabs
  document.querySelectorAll(".screen-tab").forEach((tab) => {
    tab.addEventListener("click", () => switchScreen(tab.dataset.screen));
  });

  // Lookups screen
  document.getElementById("manageLookupsBtn").addEventListener("click", openLookupsScreen);
  document.getElementById("closeLookupsBtn").addEventListener("click", closeLookupsScreen);
  document.getElementById("lookupsOverlay").addEventListener("click", closeLookupsScreen);
  document.getElementById("lookupAddBtn").addEventListener("click", handleLookupAdd);
  document.getElementById("lookupNewName").addEventListener("keydown", (e) => { if (e.key === "Enter") handleLookupAdd(); });
  document.getElementById("lookupTabs").addEventListener("click", (e) => {
    const tab = e.target.closest(".lookup-tab");
    if (tab) selectLookupTab(tab.dataset.type);
  });
  document.getElementById("lookupList").addEventListener("click", (e) => {
    const editBtn = e.target.closest(".lookup-edit-btn");
    const deleteBtn = e.target.closest(".lookup-delete-btn");
    if (editBtn) {
      const id = editBtn.dataset.id;
      const item = (state.lookups[currentLookupType] || []).find((i) => String(i.id) === id);
      if (item) handleLookupEdit(currentLookupType, id, item.name);
    } else if (deleteBtn) {
      const id = deleteBtn.dataset.id;
      const item = (state.lookups[currentLookupType] || []).find((i) => String(i.id) === id);
      handleLookupDelete(currentLookupType, id, item ? item.name : "this item");
    }
  });

  wireImportWizard();
  wireFollowupEvents();
  wireOwnershipWorkload();
  wireCalendarEvents();
  wireMyFollowupsEvents();
  wireDashboardEvents();
  wireSlaSettings();
  wireStageSla();
}

// Heartbeat: poll /healthz every 20 s and show/hide the connection-lost banner
(function startHeartbeat() {
  const banner = document.getElementById("dbLostBanner");
  let lost = false;
  async function ping() {
    try {
      const res = await fetch("/healthz");
      if (res.ok) {
        if (lost) { lost = false; banner.classList.add("hidden"); await loadData(); }
      } else {
        throw new Error("not ok");
      }
    } catch {
      if (!lost) { lost = true; banner.classList.remove("hidden"); }
    }
  }
  setInterval(ping, 20_000);
})();

// =====================================================================
//  Authentication
// =====================================================================

function showLoginScreen() {
  document.body.classList.add("unauthenticated");
  document.getElementById("loginScreen").classList.remove("hidden");
}

function hideLoginScreen() {
  document.body.classList.remove("unauthenticated");
  document.getElementById("loginScreen").classList.add("hidden");
}

function applyCurrentUser(user) {
  state.currentUser = user;
  document.body.classList.toggle("read-only", user.role !== "read_write");
  document.getElementById("currentUserName").textContent =
    `${user.name} (${user.role === "read_write" ? "Read/Write" : "Read Only"})`;
}

async function fetchCurrentUser() {
  try {
    const res = await fetch("/api/auth/me", { headers: { "Content-Type": "application/json" } });
    if (!res.ok) return null;
    return (await res.json()).user;
  } catch {
    return null;
  }
}

function wireAuthEvents() {
  document.getElementById("loginForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    const username = document.getElementById("loginUsername").value.trim();
    const password = document.getElementById("loginPassword").value;
    const errorEl = document.getElementById("loginError");
    errorEl.classList.add("hidden");
    try {
      const { user } = await api("/api/auth/login", { method: "POST", body: JSON.stringify({ username, password }) });
      document.getElementById("loginForm").reset();
      applyCurrentUser(user);
      hideLoginScreen();
      await startApp();
    } catch (err) {
      errorEl.textContent = err.message;
      errorEl.classList.remove("hidden");
    }
  });

  document.getElementById("logoutBtn").addEventListener("click", async () => {
    try { await api("/api/auth/logout", { method: "POST" }); } catch {}
    location.reload();
  });

  document.getElementById("changePasswordBtn").addEventListener("click", openChangePasswordModal);
  document.getElementById("closeChangePasswordBtn").addEventListener("click", closeChangePasswordModal);
  document.getElementById("changePasswordCancelBtn").addEventListener("click", closeChangePasswordModal);
  document.getElementById("changePasswordOverlay").addEventListener("click", closeChangePasswordModal);
  document.getElementById("changePasswordForm").addEventListener("submit", handleChangePassword);
}

function openChangePasswordModal() {
  document.getElementById("changePasswordForm").reset();
  document.getElementById("changePasswordErrors").classList.add("hidden");
  document.getElementById("changePasswordSuccess").classList.add("hidden");
  document.getElementById("changePasswordOverlay").classList.remove("hidden");
  document.getElementById("changePasswordModal").classList.remove("hidden");
  lockBodyScroll();
}

function closeChangePasswordModal() {
  document.getElementById("changePasswordOverlay").classList.add("hidden");
  document.getElementById("changePasswordModal").classList.add("hidden");
  unlockBodyScroll();
}

async function handleChangePassword(e) {
  e.preventDefault();
  const currentPassword = document.getElementById("currentPassword").value;
  const newPassword = document.getElementById("newPassword").value;
  const confirmNewPassword = document.getElementById("confirmNewPassword").value;
  const errorsEl = document.getElementById("changePasswordErrors");
  const successEl = document.getElementById("changePasswordSuccess");
  errorsEl.classList.add("hidden");
  successEl.classList.add("hidden");

  if (newPassword !== confirmNewPassword) {
    errorsEl.textContent = "New password and confirmation do not match.";
    errorsEl.classList.remove("hidden");
    return;
  }

  try {
    await api("/api/auth/me/password", {
      method: "PUT",
      body: JSON.stringify({ currentPassword, newPassword }),
    });
    document.getElementById("changePasswordForm").reset();
    successEl.classList.remove("hidden");
  } catch (err) {
    errorsEl.textContent = err.errors ? err.errors.join(" ") : err.message;
    errorsEl.classList.remove("hidden");
  }
}

(async function bootstrap() {
  wireAuthEvents();
  const user = await fetchCurrentUser();
  if (user) {
    applyCurrentUser(user);
    await startApp();
  } else {
    showLoginScreen();
  }
})();

async function startApp() {
  state.visibleCols = loadColumnPrefs();
  renderTableHeader();
  renderColConfigDropdown();
  wireEvents();
  applyDensity(loadDensityPref());
  await loadLookups();
  await loadFollowedIds();
  await loadRequests();
  state.incidentVisibleCols = (() => {
    const saved = (() => { try { return JSON.parse(localStorage.getItem(INCIDENT_COLS_STORAGE_KEY)); } catch { return null; } })();
    return new Set(Array.isArray(saved) ? saved : INCIDENT_TABLE_COLUMNS.filter((c) => c.defaultVisible).map((c) => c.key));
  })();
}

// =====================================================================
//  Import & Merge Wizard
// =====================================================================
