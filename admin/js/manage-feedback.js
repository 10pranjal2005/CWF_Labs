
import { auth, db } from "../../js/firebase-config.js";

import {
  onAuthStateChanged,
  signOut
} from "https://www.gstatic.com/firebasejs/10.13.2/firebase-auth.js";

import {
  collection,
  doc,
  getDoc,
  onSnapshot,
  updateDoc,
  serverTimestamp,
  orderBy,
  query,
  writeBatch
} from "https://www.gstatic.com/firebasejs/10.13.2/firebase-firestore.js";


document.addEventListener("DOMContentLoaded", () => {

  // ==========================================
  // DOM ELEMENTS
  // ==========================================

  const feedbackList = document.getElementById("feedbackList");
  const loading = document.getElementById("feedbackLoading");
  const emptyState = document.getElementById("feedbackEmptyState");
  const messageBox = document.getElementById("feedbackPageMessage");

  const searchInput = document.getElementById("searchFeedback");
  const statusFilter = document.getElementById("filterFeedbackStatus");
  const visibilityFilter = document.getElementById("filterFeedbackVisibility");

  const totalCount = document.getElementById("totalFeedbackCount");
  const pendingCount = document.getElementById("pendingFeedbackCount");
  const approvedCount = document.getElementById("approvedFeedbackCount");
  const rejectedCount = document.getElementById("rejectedFeedbackCount");
  const visibleCount = document.getElementById("visibleFeedbackCount");

  const logoutBtn = document.getElementById("logoutBtn");


  // ==========================================
  // APPLICATION STATE
  // ==========================================

  let allFeedback = [];
  let unsubscribeFeedback = null;
  let currentAdmin = null;


  // ==========================================
  // INITIAL DOM VALIDATION
  // ==========================================

  const requiredElements = {
    feedbackList,
    loading,
    emptyState,
    messageBox,
    searchInput,
    statusFilter,
    visibilityFilter,
    totalCount,
    pendingCount,
    approvedCount,
    rejectedCount,
    visibleCount,
    logoutBtn
  };

  const missingElements = Object.entries(requiredElements)
    .filter(([, element]) => !element)
    .map(([name]) => name);

  if (missingElements.length > 0) {
    console.error("Missing HTML elements:", missingElements);

    document.body.style.display = "block";

    if (messageBox) {
      messageBox.textContent =
        "Page configuration error. Missing elements: " +
        missingElements.join(", ");
    }

    if (loading) loading.classList.add("d-none");
    return;
  }


  // ==========================================
  // MESSAGE HANDLING
  // ==========================================

  function showMessage(type, message) {
    messageBox.replaceChildren();

    const alert = document.createElement("div");

    alert.className =
      `alert alert-${type} alert-dismissible fade show`;

    alert.setAttribute("role", "alert");
    alert.textContent = message;

    const close = document.createElement("button");

    close.type = "button";
    close.className = "btn-close";
    close.setAttribute("data-bs-dismiss", "alert");
    close.setAttribute("aria-label", "Close");

    alert.appendChild(close);
    messageBox.appendChild(alert);
  }


  // ==========================================
  // UTILITY FUNCTIONS
  // ==========================================

  function normalize(value = "") {
    return String(value).toLowerCase().trim();
  }


  function formatDate(timestamp) {

    if (!timestamp) return "Date unavailable";

    const date = typeof timestamp.toDate === "function"
      ? timestamp.toDate()
      : new Date(timestamp);

    if (Number.isNaN(date.getTime())) {
      return "Date unavailable";
    }

    return date.toLocaleString("en-IN", {
      day: "2-digit",
      month: "short",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit"
    });
  }


  function makeElement(tag, className, text) {

    const element = document.createElement(tag);

    if (className) {
      element.className = className;
    }

    if (text !== undefined) {
      element.textContent = text;
    }

    return element;
  }


  function makeButton(label, className, iconClass, handler) {

    const button = document.createElement("button");

    button.type = "button";
    button.className = `btn ${className}`;

    if (iconClass) {

      const icon = document.createElement("i");

      icon.className = `${iconClass} me-1`;

      button.appendChild(icon);
    }

    button.appendChild(document.createTextNode(label));

    button.addEventListener("click", handler);

    return button;
  }


  function getPhoneLinks(phone) {

    const cleaned = String(phone || "").replace(/[^\d+]/g, "");

    const digits = cleaned.replace(/\D/g, "");

    if (!digits) return null;

    return {
      call: `tel:${cleaned}`,
      whatsapp: `https://wa.me/${digits}`
    };
  }


  // ==========================================
  // ADMIN VERIFICATION
  // ==========================================

  async function verifyAdmin(user) {

    const email = String(user.email || "").trim();

    console.log("----------------------------------");
    console.log("FEEDBACK ADMIN VERIFICATION");
    console.log("Authenticated user:", email);
    console.log("Firebase UID:", user.uid);
    console.log("Expected admin document:", `admins/${email}`);
    console.log("----------------------------------");

    if (!email) {
      throw new Error(
        "The signed-in Firebase account has no email address."
      );
    }

    const adminRef = doc(db, "admins", email);

    const adminSnapshot = await getDoc(adminRef);

    console.log(
      "Admin document exists:",
      adminSnapshot.exists()
    );

    if (!adminSnapshot.exists()) {

      throw new Error(
        `Admin document not found at admins/${email}. ` +
        "Your admin document ID must match the authenticated email."
      );
    }

    const adminData = adminSnapshot.data();

    console.log("Admin document data:", adminData);

    if (adminData.email !== email) {

      throw new Error(
        "The email field in the admin document does not match " +
        "the authenticated Firebase email."
      );
    }

    if (adminData.approved !== true) {

      throw new Error(
        "Your admin account exists but approved is not Boolean true."
      );
    }

    console.log("Admin verification successful.");

    return {
      uid: user.uid,
      email,
      name: adminData.name || user.displayName || "Admin",
      role: adminData.role || "admin"
    };
  }


  // ==========================================
  // FEEDBACK STATISTICS
  // ==========================================

  function updateStats() {

    totalCount.textContent = allFeedback.length;

    pendingCount.textContent = allFeedback.filter(
      item => normalize(item.status || "pending") === "pending"
    ).length;

    approvedCount.textContent = allFeedback.filter(
      item => normalize(item.status) === "approved"
    ).length;

    rejectedCount.textContent = allFeedback.filter(
      item => normalize(item.status) === "rejected"
    ).length;
  }


  // ==========================================
  // SEARCH AND FILTER
  // ==========================================

  function getFilteredFeedback() {

    const search = normalize(searchInput.value);
    const status = normalize(statusFilter.value);
    const visibility = normalize(visibilityFilter.value);

    return allFeedback.filter(item => {

      const itemStatus = normalize(item.status || "pending");

      const isActive = item.active === true;

      const searchText = [
        item.customerName,
        item.serviceType,
        item.feedbackText
      ].map(normalize).join(" ");

      const matchesSearch =
        !search || searchText.includes(search);

      const matchesStatus =
        status === "all" || itemStatus === status;

      const matchesVisibility =
        visibility === "all" ||
        (visibility === "active" && isActive) ||
        (visibility === "inactive" && !isActive);

      return (
        matchesSearch &&
        matchesStatus &&
        matchesVisibility
      );
    });
  }


  // ==========================================
  // FEEDBACK CARD
  // ==========================================

  function createFeedbackCard(item) {

    const status = normalize(item.status || "pending");

    const isApproved = status === "approved";
    const isActive = item.active === true;

    const wrapper = makeElement("div", "col-12");

    const card = makeElement(
      "div",
      "card feedback-card shadow-sm"
    );

    const body = makeElement(
      "div",
      "card-body p-3 p-md-4"
    );

    const topRow = makeElement(
      "div",
      "d-flex flex-column flex-lg-row justify-content-between gap-3"
    );

    const customerSection = makeElement(
      "div",
      "flex-grow-1"
    );

    const heading = makeElement(
      "h3",
      "h5 fw-bold mb-1",
      item.customerName || "Customer"
    );

    const service = makeElement(
      "p",
      "text-muted mb-2",
      item.serviceType || "General Feedback"
    );

    const rating = makeElement(
      "div",
      "feedback-rating mb-3"
    );

    const numericRating = Math.max(
      0,
      Math.min(5, Number(item.rating) || 0)
    );

    rating.textContent =
      "★".repeat(numericRating) +
      "☆".repeat(5 - numericRating);

    const feedbackText = makeElement(
      "p",
      "feedback-message mb-3",
      item.feedbackText || "No feedback message."
    );

    const date = makeElement(
      "small",
      "text-muted",
      `Submitted: ${formatDate(item.createdAt)}`
    );

    customerSection.append(
      heading,
      service,
      rating,
      feedbackText,
      date
    );


    // ACTION SECTION

    const actionSection = makeElement(
      "div",
      "d-flex flex-column gap-2"
    );

    const badgeRow = makeElement(
      "div",
      "d-flex flex-wrap gap-2"
    );

    const statusBadge = makeElement(
      "span",
      `badge ${
        status === "approved"
          ? "bg-success"
          : status === "rejected"
          ? "bg-danger"
          : "bg-warning text-dark"
      }`,
      status.charAt(0).toUpperCase() + status.slice(1)
    );

    badgeRow.appendChild(statusBadge);

    if (isApproved) {

      badgeRow.appendChild(
        makeElement(
          "span",
          `badge ${isActive ? "bg-primary" : "bg-secondary"}`,
          isActive
            ? "Visible on Homepage"
            : "Hidden from Homepage"
        )
      );
    }

    actionSection.appendChild(badgeRow);


    // CUSTOMER CONTACT

    const phoneLinks = getPhoneLinks(item.privatePhone || "");

    if (phoneLinks) {

      const contactRow = makeElement(
        "div",
        "d-flex flex-wrap gap-2 feedback-actions"
      );

      const callLink = document.createElement("a");

      callLink.href = phoneLinks.call;
      callLink.className = "btn btn-outline-primary btn-sm";
      callLink.innerHTML =
        '<i class="bi bi-telephone me-1"></i>Call';

      const whatsappLink = document.createElement("a");

      whatsappLink.href = phoneLinks.whatsapp;
      whatsappLink.target = "_blank";
      whatsappLink.rel = "noopener noreferrer";
      whatsappLink.className = "btn btn-outline-success btn-sm";

      whatsappLink.innerHTML =
        '<i class="bi bi-whatsapp me-1"></i>WhatsApp';

      contactRow.append(callLink, whatsappLink);

      actionSection.appendChild(contactRow);

    } else {

      actionSection.appendChild(
        makeElement(
          "small",
          "text-muted",
          "No contact number available."
        )
      );
    }


    // MODERATION BUTTONS

    const actionButtons = makeElement(
      "div",
      "d-flex flex-wrap gap-2 feedback-actions mt-2"
    );

    if (status === "pending") {

      actionButtons.append(

        makeButton(
          "Approve",
          "btn-success btn-sm",
          "bi bi-check-circle",
          () => updateFeedbackStatus(item.id, "approved", true)
        ),

        makeButton(
          "Reject",
          "btn-outline-danger btn-sm",
          "bi bi-x-circle",
          () => updateFeedbackStatus(item.id, "rejected", false)
        )

      );

    } else if (status === "approved") {

      actionButtons.appendChild(

        makeButton(
          isActive ? "Deactivate" : "Reactivate",
          isActive
            ? "btn-outline-secondary btn-sm"
            : "btn-primary btn-sm",
          isActive ? "bi bi-eye-slash" : "bi bi-eye",
          () => toggleFeedbackVisibility(item.id, !isActive)
        )

      );

      actionButtons.appendChild(

        makeButton(
          "Reject",
          "btn-outline-danger btn-sm",
          "bi bi-x-circle",
          () => updateFeedbackStatus(item.id, "rejected", false)
        )

      );

    } else if (status === "rejected") {

      actionButtons.appendChild(

        makeButton(
          "Approve",
          "btn-success btn-sm",
          "bi bi-check-circle",
          () => updateFeedbackStatus(item.id, "approved", true)
        )

      );
    }


    // DELETE BUTTON

    actionButtons.appendChild(

      makeButton(
        "Delete",
        "btn-danger btn-sm",
        "bi bi-trash",
        () => deleteFeedback(item.id)
      )

    );


    actionSection.appendChild(actionButtons);

    topRow.append(customerSection, actionSection);

    body.appendChild(topRow);

    card.appendChild(body);

    wrapper.appendChild(card);

    return wrapper;
  }


  // ==========================================
  // RENDER FEEDBACK
  // ==========================================

  function renderFeedback() {

    const filtered = getFilteredFeedback();

    feedbackList.replaceChildren();

    visibleCount.textContent =
      `${filtered.length} record${filtered.length === 1 ? "" : "s"}`;

    emptyState.classList.toggle(
      "d-none",
      filtered.length !== 0
    );

    filtered.forEach(item => {

      feedbackList.appendChild(
        createFeedbackCard(item)
      );

    });
  }


  // ==========================================
  // APPROVE / REJECT FEEDBACK
  // ==========================================

  async function updateFeedbackStatus(id, status, active) {

    const confirmation = status === "approved"
      ? "Approve this feedback and display it on the homepage?"
      : "Reject this feedback?";

    if (!window.confirm(confirmation)) return;

    try {

      await updateDoc(
        doc(db, "feedbacks", id),
        {
          status,
          active,
          reviewedAt: serverTimestamp(),
          reviewedBy: currentAdmin.email
        }
      );

      showMessage(
        "success",
        status === "approved"
          ? "Feedback approved successfully."
          : "Feedback rejected successfully."
      );

    } catch (error) {

      console.error(
        "Feedback status update failed:",
        error
      );

      showMessage(
        "danger",
        `Could not update feedback: ${error.message}`
      );
    }
  }


  // ==========================================
  // ACTIVATE / DEACTIVATE FEEDBACK
  // ==========================================

  async function toggleFeedbackVisibility(id, active) {

    try {

      await updateDoc(
        doc(db, "feedbacks", id),
        {
          active,
          updatedAt: serverTimestamp(),
          updatedBy: currentAdmin.email
        }
      );

      showMessage(
        "success",
        active
          ? "Feedback is now visible on the homepage."
          : "Feedback has been hidden from the homepage."
      );

    } catch (error) {

      console.error(
        "Feedback visibility update failed:",
        error
      );

      showMessage(
        "danger",
        `Could not change visibility: ${error.message}`
      );
    }
  }


  // ==========================================
  // DELETE FEEDBACK
  // ==========================================

  async function deleteFeedback(id) {

    const confirmed = window.confirm(
      "Permanently delete this feedback and its private contact information?"
    );

    if (!confirmed) return;

    try {

      const batch = writeBatch(db);

      batch.delete(
        doc(db, "feedbacks", id)
      );

      batch.delete(
        doc(db, "feedback_private", id)
      );

      await batch.commit();

      showMessage(
        "success",
        "Feedback deleted successfully."
      );

    } catch (error) {

      console.error(
        "Feedback deletion failed:",
        error
      );

      showMessage(
        "danger",
        `Could not delete feedback: ${error.message}`
      );
    }
  }


  // ==========================================
  // LOAD PRIVATE PHONE NUMBERS
  // ==========================================

  async function loadPrivatePhoneNumbers(items) {

    const results = await Promise.all(

      items.map(async item => {

        try {

          const privateSnapshot = await getDoc(
            doc(db, "feedback_private", item.id)
          );

          return {
            ...item,
            privatePhone: privateSnapshot.exists()
              ? privateSnapshot.data().phone || ""
              : ""
          };

        } catch (error) {

          console.error(
            `Could not load private contact for feedback ${item.id}:`,
            error
          );

          return {
            ...item,
            privatePhone: ""
          };
        }
      })

    );

    return results;
  }


  // ==========================================
  // FIRESTORE FEEDBACK LISTENER
  // ==========================================

  function startFeedbackListener() {

    console.log("Starting feedback Firestore listener...");

    const feedbackQuery = query(
      collection(db, "feedbacks"),
      orderBy("createdAt", "desc")
    );

    unsubscribeFeedback = onSnapshot(

      feedbackQuery,

      async snapshot => {

        console.log(
          "Feedback documents received:",
          snapshot.size
        );

        loading.classList.add("d-none");

        const records = snapshot.docs.map(docSnapshot => ({
          id: docSnapshot.id,
          ...docSnapshot.data()
        }));

        try {

          allFeedback = await loadPrivatePhoneNumbers(records);

          updateStats();
          renderFeedback();

          console.log(
            "Feedback successfully rendered:",
            allFeedback.length
          );

        } catch (error) {

          console.error(
            "Could not prepare feedback list:",
            error
          );

          showMessage(
            "danger",
            `Could not prepare feedback: ${error.message}`
          );
        }
      },

      error => {

        console.error(
          "Feedback listener failed:",
          error
        );

        loading.classList.add("d-none");

        showMessage(
          "danger",
          `Unable to load feedback. ${error.code || ""} ${error.message}`
        );
      }

    );
  }


  // ==========================================
  // LOGOUT
  // ==========================================

  logoutBtn.addEventListener("click", async () => {

    try {

      if (unsubscribeFeedback) {
        unsubscribeFeedback();
      }

      await signOut(auth);

      window.location.replace("/admin/login.html");

    } catch (error) {

      console.error("Logout failed:", error);

      showMessage(
        "danger",
        `Could not log out: ${error.message}`
      );
    }
  });


  // ==========================================
  // SEARCH AND FILTER EVENTS
  // ==========================================

  searchInput.addEventListener("input", renderFeedback);

  statusFilter.addEventListener("change", renderFeedback);

  visibilityFilter.addEventListener("change", renderFeedback);


  // ==========================================
  // AUTHENTICATION STATE
  // ==========================================

  onAuthStateChanged(auth, async user => {

    if (!user) {

      console.warn(
        "No authenticated user. Redirecting to admin login."
      );

      window.location.replace("/admin/login.html");

      return;
    }

    console.log(
      "Firebase authentication detected:",
      user.email
    );

    try {

      currentAdmin = await verifyAdmin(user);

      if (!currentAdmin) {

        throw new Error(
          "Admin verification could not be completed."
        );
      }

      console.log(
        "Authenticated admin:",
        currentAdmin
      );

      document.body.style.display = "block";

      loading.classList.remove("d-none");

      startFeedbackListener();

    } catch (error) {

      console.error(
        "ADMIN VERIFICATION ERROR:",
        error
      );

      // Keep the user signed in temporarily so that
      // the actual verification error can be inspected.

      document.body.style.display = "block";

      loading.classList.add("d-none");

      showMessage(
        "danger",
        `Admin verification failed: ${error.code || "Error"} - ${error.message}`
      );

      console.error(
        "Check the admins collection document ID, email field, " +
        "approved field, and Firestore security rules."
      );
    }

  });

});
