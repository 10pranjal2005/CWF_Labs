
import { db } from "./firebase-config.js";

import {
  collection,
  addDoc,
  serverTimestamp
} from "https://www.gstatic.com/firebasejs/10.13.2/firebase-firestore.js";

document.addEventListener("DOMContentLoaded", () => {
  const contactGrid = document.getElementById("contactCardsGrid");
  const queryForm = document.getElementById("customerQueryForm");
  const queryModalElement = document.getElementById("customerQueryModal");
  const submitButton = document.getElementById("submitCustomerQuery");
  const formMessage = document.getElementById("queryFormMessage");

  if (!contactGrid || !queryForm || !queryModalElement) {
    console.error("Register Your Query: Required page elements are missing.");
    return;
  }

  const queryModal = bootstrap.Modal.getOrCreateInstance(queryModalElement);

  // -----------------------------------------
  // INSERT QUERY CARD
  // -----------------------------------------

  function insertQueryCard() {
    if (document.getElementById("registerQueryCard")) return;

    const column = document.createElement("div");
    column.className = "col-12 col-md-6 col-lg-4";
    column.id = "registerQueryCard";

    column.innerHTML = `
      <div class="card border-0 shadow-sm h-100 text-center">
        <div class="card-body p-4 d-flex flex-column align-items-center">

          <div class="feature-icon mb-3">
            <i class="bi bi-chat-square-text"></i>
          </div>

          <h4 class="fw-bold mb-3">Register Your Query</h4>

          <p class="text-muted mb-4">
            Have a question or need assistance?
            Submit your query and our team will get back to you.
          </p>

          <button
            type="button"
            class="btn btn-primary mt-auto"
            data-bs-toggle="modal"
            data-bs-target="#customerQueryModal">

            <i class="bi bi-pencil-square me-2"></i>
            Submit Your Query

          </button>

        </div>
      </div>
    `;

    contactGrid.appendChild(column);
  }

  // The existing contact.js renderer replaces the grid contents.
  // Observe it and restore our card after each Firestore render.
  const observer = new MutationObserver(() => {
    insertQueryCard();
  });

  observer.observe(contactGrid, {
    childList: true
  });

  // Add immediately as well, including when the grid is initially empty.
  insertQueryCard();

  // -----------------------------------------
  // FORM SUBMISSION
  // -----------------------------------------

  queryForm.addEventListener("submit", async (event) => {
    event.preventDefault();

    if (!queryForm.reportValidity()) return;

    const name = document.getElementById("queryCustomerName").value.trim();
    const phone = document.getElementById("queryCustomerPhone").value.trim();
    const queryText = document.getElementById("queryCustomerMessage").value.trim();

    const normalizedPhone = phone.replace(/[\s()-]/g, "");

    if (name.length < 2 || name.length > 100) {
      showMessage("Please enter a valid name.", "danger");
      return;
    }

    if (!/^\+?\d{10,15}$/.test(normalizedPhone)) {
      showMessage("Please enter a valid phone number.", "danger");
      return;
    }

    if (queryText.length < 5 || queryText.length > 2000) {
      showMessage("Your query must contain between 5 and 2000 characters.", "danger");
      return;
    }

    submitButton.disabled = true;
    submitButton.innerHTML = `
      <span class="spinner-border spinner-border-sm me-2"></span>
      Submitting...
    `;

    try {
      await addDoc(collection(db, "queries"), {
        name,
        phone: normalizedPhone,
        query: queryText,
        status: "new",
        createdAt: serverTimestamp()
      });

      showMessage(
        "Your query has been submitted successfully. Thank you for contacting CWF Labs!",
        "success"
      );

      queryForm.reset();

      setTimeout(() => {
        queryModal.hide();
        formMessage.className = "d-none";
        formMessage.textContent = "";
      }, 2200);

    } catch (error) {
      console.error("Query submission failed:", error);

      showMessage(
        "Unable to submit your query right now. Please try again.",
        "danger"
      );

    } finally {
      submitButton.disabled = false;
      submitButton.innerHTML = `
        <i class="bi bi-send me-2"></i>
        Submit Query
      `;
    }
  });

  function showMessage(message, type) {
    formMessage.textContent = message;
    formMessage.className = `alert alert-${type} mt-3`;
  }

  queryModalElement.addEventListener("hidden.bs.modal", () => {
    if (formMessage.classList.contains("alert-success")) {
      queryForm.reset();
    }

    formMessage.className = "d-none";
    formMessage.textContent = "";
  });
});
