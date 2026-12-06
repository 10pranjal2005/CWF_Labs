
import { auth, db } from "../../js/firebase-config.js";

import {
  onAuthStateChanged,
  signOut
} from "https://www.gstatic.com/firebasejs/10.13.2/firebase-auth.js";

import {
  collection,
  doc,
  getDoc,
  query,
  orderBy,
  onSnapshot,
  updateDoc,
  deleteDoc,
  serverTimestamp
} from "https://www.gstatic.com/firebasejs/10.13.2/firebase-firestore.js";

document.addEventListener("DOMContentLoaded", () => {

  const tableBody = document.getElementById("queriesTableBody");
  const mobileGrid = document.getElementById("queriesMobileGrid");

  const loading = document.getElementById("queriesLoading");
  const emptyState = document.getElementById("queriesEmpty");
  const errorBox = document.getElementById("queriesError");

  const searchInput = document.getElementById("searchQueries");
  const statusFilter = document.getElementById("filterQueryStatus");
  const refreshButton = document.getElementById("refreshQueriesBtn");

  const totalCount = document.getElementById("totalQueriesCount");
  const newCount = document.getElementById("newQueriesCount");
  const resolvedCount = document.getElementById("resolvedQueriesCount");

  const detailsModalElement = document.getElementById("queryDetailsModal");
  const detailsModal = bootstrap.Modal.getOrCreateInstance(detailsModalElement);

  let currentUser = null;
  let allQueries = [];
  let unsubscribeQueries = null;

  // -----------------------------------------
  // HELPERS
  // -----------------------------------------

  function normalize(value = "") {
    return String(value).toLowerCase().trim();
  }

  function setLoading(value) {
    loading.classList.toggle("d-none", !value);
  }

  function showError(message) {
    errorBox.textContent = message;
    errorBox.classList.remove("d-none");
  }

  function hideError() {
    errorBox.textContent = "";
    errorBox.classList.add("d-none");
  }

  function formatDate(timestamp) {
    if (!timestamp || typeof timestamp.toDate !== "function") {
      return "Just now";
    }

    return timestamp.toDate().toLocaleString("en-IN", {
      day: "2-digit",
      month: "short",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit"
    });
  }

  function cleanPhone(phone = "") {
    return String(phone).replace(/\D/g, "");
  }

  function createTextCell(value) {
    const cell = document.createElement("td");
    cell.textContent = value || "—";
    return cell;
  }

  // -----------------------------------------
  // ADMIN VERIFICATION
  // -----------------------------------------

  async function verifyAdmin(user) {
    if (!user || !user.email) {
      window.location.replace("login.html");
      return false;
    }

    const email = user.email.trim().toLowerCase();

    try {
      const adminRef = doc(db, "admins", email);
      const adminSnapshot = await getDoc(adminRef);

      if (!adminSnapshot.exists()) {
        await signOut(auth);
        window.location.replace("login.html");
        return false;
      }

      const adminData = adminSnapshot.data();

      if (
        adminData.email !== email ||
        adminData.approved !== true
      ) {
        await signOut(auth);
        window.location.replace("login.html");
        return false;
      }

      currentUser = user;
      document.body.style.display = "block";

      return true;

    } catch (error) {
      console.error("Admin verification failed:", error);
      showError("Unable to verify administrator access.");
      return false;
    }
  }

  // -----------------------------------------
  // LIVE FIRESTORE QUERIES
  // -----------------------------------------

  function startQueryListener() {
    if (unsubscribeQueries) {
      unsubscribeQueries();
    }

    setLoading(true);
    hideError();

    const queriesRef = collection(db, "queries");

    const queriesQuery = query(
      queriesRef,
      orderBy("createdAt", "desc")
    );

    unsubscribeQueries = onSnapshot(
      queriesQuery,

      (snapshot) => {

        allQueries = snapshot.docs.map((document) => ({
          id: document.id,
          ...document.data()
        }));

        updateStatistics();
        renderQueries();

        setLoading(false);

      },

      (error) => {
        console.error("Query listener failed:", error);

        setLoading(false);

        showError(
          "Unable to load queries. Please check Firestore permissions and try again."
        );
      }
    );
  }

  // -----------------------------------------
  // STATISTICS
  // -----------------------------------------

  function updateStatistics() {
    const total = allQueries.length;

    const newQueries = allQueries.filter(
      (item) => item.status === "new"
    ).length;

    const resolvedQueries = allQueries.filter(
      (item) => item.status === "resolved"
    ).length;

    totalCount.textContent = total;
    newCount.textContent = newQueries;
    resolvedCount.textContent = resolvedQueries;
  }

  // -----------------------------------------
  // FILTERING
  // -----------------------------------------

  function getFilteredQueries() {
    const search = normalize(searchInput.value);
    const selectedStatus = statusFilter.value;

    return allQueries.filter((item) => {

      const matchesSearch =
        normalize(item.name).includes(search) ||
        normalize(item.phone).includes(search) ||
        normalize(item.query).includes(search);

      const matchesStatus =
        selectedStatus === "all" ||
        item.status === selectedStatus;

      return matchesSearch && matchesStatus;
    });
  }

  // -----------------------------------------
  // STATUS BADGE
  // -----------------------------------------

  function createStatusBadge(status) {
    const badge = document.createElement("span");

    badge.className = status === "resolved"
      ? "badge bg-success"
      : "badge bg-warning text-dark";

    badge.textContent = status === "resolved"
      ? "Resolved"
      : "New";

    return badge;
  }

  // -----------------------------------------
  // ACTION BUTTONS
  // -----------------------------------------

  async function updateQueryStatus(id, newStatus) {
    if (!currentUser) return;

    try {
      await updateDoc(doc(db, "queries", id), {
        status: newStatus,
        updatedAt: serverTimestamp(),
        updatedBy: currentUser.email
      });

    } catch (error) {
      console.error("Status update failed:", error);
      alert("Unable to update query status. Please try again.");
    }
  }

  async function removeQuery(id) {
    const confirmed = window.confirm(
      "Are you sure you want to permanently delete this query?"
    );

    if (!confirmed) return;

    try {
      await deleteDoc(doc(db, "queries", id));

    } catch (error) {
      console.error("Query deletion failed:", error);
      alert("Unable to delete this query. Please try again.");
    }
  }

  function createActionButtons(item) {
    const wrapper = document.createElement("div");
    wrapper.className = "d-flex flex-wrap gap-2";

    const viewButton = document.createElement("button");
    viewButton.type = "button";
    viewButton.className = "btn btn-sm btn-outline-primary";
    viewButton.innerHTML = '<i class="bi bi-eye"></i>';
    viewButton.title = "View query";

    viewButton.addEventListener("click", () => {
      showQueryDetails(item);
    });

    const statusButton = document.createElement("button");
    statusButton.type = "button";

    statusButton.className = item.status === "resolved"
      ? "btn btn-sm btn-outline-warning"
      : "btn btn-sm btn-outline-success";

    statusButton.innerHTML = item.status === "resolved"
      ? '<i class="bi bi-arrow-counterclockwise"></i>'
      : '<i class="bi bi-check-circle"></i>';

    statusButton.title = item.status === "resolved"
      ? "Mark as new"
      : "Mark as resolved";

    statusButton.addEventListener("click", () => {
      updateQueryStatus(
        item.id,
        item.status === "resolved" ? "new" : "resolved"
      );
    });

    const callButton = document.createElement("a");
    callButton.className = "btn btn-sm btn-outline-dark";
    callButton.href = `tel:${item.phone || ""}`;
    callButton.innerHTML = '<i class="bi bi-telephone"></i>';
    callButton.title = "Call customer";

    const whatsappButton = document.createElement("a");
    whatsappButton.className = "btn btn-sm btn-outline-success";
    whatsappButton.href =
      `https://wa.me/${cleanPhone(item.phone)}`;

    whatsappButton.target = "_blank";
    whatsappButton.rel = "noopener noreferrer";
    whatsappButton.innerHTML = '<i class="bi bi-whatsapp"></i>';
    whatsappButton.title = "WhatsApp customer";

    const deleteButton = document.createElement("button");
    deleteButton.type = "button";
    deleteButton.className = "btn btn-sm btn-outline-danger";
    deleteButton.innerHTML = '<i class="bi bi-trash"></i>';
    deleteButton.title = "Delete query";

    deleteButton.addEventListener("click", () => {
      removeQuery(item.id);
    });

    wrapper.append(
      viewButton,
      statusButton,
      callButton,
      whatsappButton,
      deleteButton
    );

    return wrapper;
  }

  // -----------------------------------------
  // QUERY DETAILS MODAL
  // -----------------------------------------

  function showQueryDetails(item) {
    document.getElementById("detailQueryName").textContent =
      item.name || "—";

    document.getElementById("detailQueryPhone").textContent =
      item.phone || "—";

    document.getElementById("detailQueryText").textContent =
      item.query || "—";

    document.getElementById("detailQueryDate").textContent =
      formatDate(item.createdAt);

    detailsModal.show();
  }

  // -----------------------------------------
  // DESKTOP TABLE
  // -----------------------------------------

  function renderDesktopTable(items) {
    tableBody.replaceChildren();

    items.forEach((item) => {

      const row = document.createElement("tr");

      row.appendChild(createTextCell(item.name));
      row.appendChild(createTextCell(item.phone));

      const queryCell = document.createElement("td");
      queryCell.textContent = item.query || "—";
      queryCell.style.maxWidth = "280px";
      queryCell.style.whiteSpace = "pre-wrap";
      queryCell.style.overflowWrap = "anywhere";

      row.appendChild(queryCell);

      row.appendChild(
        createTextCell(formatDate(item.createdAt))
      );

      const statusCell = document.createElement("td");
      statusCell.appendChild(createStatusBadge(item.status));
      row.appendChild(statusCell);

      const actionCell = document.createElement("td");
      actionCell.className = "text-end";
      actionCell.appendChild(createActionButtons(item));
      row.appendChild(actionCell);

      tableBody.appendChild(row);
    });
  }

  // -----------------------------------------
  // MOBILE CARDS
  // -----------------------------------------

  function renderMobileCards(items) {
    mobileGrid.replaceChildren();

    items.forEach((item) => {

      const card = document.createElement("div");
      card.className = "card border-0 shadow-sm";

      const body = document.createElement("div");
      body.className = "card-body p-3";

      const heading = document.createElement("div");
      heading.className =
        "d-flex justify-content-between align-items-start gap-2 mb-3";

      const name = document.createElement("h6");
      name.className = "fw-bold mb-0";
      name.textContent = item.name || "Unknown Customer";

      heading.append(name, createStatusBadge(item.status));

      const phone = document.createElement("p");
      phone.className = "small mb-2";
      phone.textContent = `Phone: ${item.phone || "—"}`;

      const queryText = document.createElement("p");
      queryText.className = "text-muted mb-3";
      queryText.textContent = item.query || "—";
      queryText.style.whiteSpace = "pre-wrap";
      queryText.style.overflowWrap = "anywhere";

      const date = document.createElement("p");
      date.className = "small text-muted mb-3";
      date.textContent = `Submitted: ${formatDate(item.createdAt)}`;

      body.append(
        heading,
        phone,
        queryText,
        date,
        createActionButtons(item)
      );

      card.appendChild(body);
      mobileGrid.appendChild(card);
    });
  }

  // -----------------------------------------
  // MAIN RENDER FUNCTION
  // -----------------------------------------

  function renderQueries() {
    const filteredQueries = getFilteredQueries();

    const isEmpty = filteredQueries.length === 0;

    emptyState.classList.toggle("d-none", !isEmpty);

    document
      .getElementById("queriesTableContainer")
      .classList.toggle("d-none", isEmpty);

    mobileGrid.classList.toggle("d-none", isEmpty);

    if (isEmpty) {
      tableBody.replaceChildren();
      mobileGrid.replaceChildren();
      return;
    }

    renderDesktopTable(filteredQueries);
    renderMobileCards(filteredQueries);
  }

  // -----------------------------------------
  // EVENTS
  // -----------------------------------------

  searchInput.addEventListener("input", renderQueries);
  statusFilter.addEventListener("change", renderQueries);

  refreshButton.addEventListener("click", () => {
    if (currentUser) {
      startQueryListener();
    }
  });

  // -----------------------------------------
  // AUTHENTICATION
  // -----------------------------------------

  onAuthStateChanged(auth, async (user) => {

    if (!user) {
      window.location.replace("login.html");
      return;
    }

    const authorized = await verifyAdmin(user);

    if (authorized) {
      startQueryListener();
    }

  });

  window.addEventListener("beforeunload", () => {
    if (unsubscribeQueries) {
      unsubscribeQueries();
    }
  });

});
