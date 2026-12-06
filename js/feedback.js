
import { db, analytics } from "./firebase-config.js";

import { logEvent } from "https://www.gstatic.com/firebasejs/10.13.2/firebase-analytics.js";

import {
  collection,
  doc,
  writeBatch,
  serverTimestamp
} from "https://www.gstatic.com/firebasejs/10.13.2/firebase-firestore.js";

document.addEventListener("DOMContentLoaded", () => {
  const form = document.getElementById("feedbackForm");
  const message = document.getElementById("feedbackMessage");
  const stars = document.querySelectorAll("#ratingStars i");

  if (!form || !message) return;

  let rating = 0;
  let isSubmitting = false;

  // GA4 event helper
  function trackAnalyticsEvent(eventName, parameters = {}) {
    try {
      if (analytics) {
        logEvent(analytics, eventName, parameters);
      }
    } catch (error) {
      console.warn(`GA4 event "${eventName}" failed:`, error);
    }
  }

  function showMessage(type, text) {
    message.replaceChildren();

    const alert = document.createElement("div");
    alert.className = `alert alert-${type}`;
    alert.setAttribute("role", "alert");
    alert.textContent = text;

    message.appendChild(alert);
  }

  function updateStars() {
    stars.forEach(star => {
      const value = Number(star.dataset.value);
      star.classList.toggle("active", value <= rating);
    });
  }

  stars.forEach(star => {
    star.setAttribute("role", "button");
    star.setAttribute("tabindex", "0");
    star.setAttribute("aria-label", `${star.dataset.value} star rating`);

    const selectRating = () => {
      rating = Number(star.dataset.value);
      updateStars();
    };

    star.addEventListener("click", selectRating);

    star.addEventListener("keydown", event => {
      if (event.key === "Enter" || event.key === " ") {
        event.preventDefault();
        selectRating();
      }
    });
  });

  form.addEventListener("submit", async event => {
    event.preventDefault();

    if (isSubmitting) return;

    const customerName =
      document.getElementById("customerName").value.trim();

    const phone =
      document.getElementById("phone").value.trim();

    const serviceType =
      document.getElementById("serviceType").value.trim();

    const feedbackText =
      document.getElementById("feedbackText").value.trim();

    if (!customerName || !phone || !serviceType || !feedbackText) {
      showMessage("warning", "Please complete all the required fields.");
      return;
    }

    if (rating < 1 || rating > 5) {
      showMessage("warning", "Please select a rating.");
      return;
    }

    const phoneDigits = phone.replace(/\D/g, "");

    if (phoneDigits.length < 10 || phoneDigits.length > 15) {
      showMessage("warning", "Please enter a valid phone number.");
      return;
    }

    const submitButton = form.querySelector('button[type="submit"]');

    const originalButtonText = submitButton
      ? submitButton.textContent
      : "";

    try {
      isSubmitting = true;

      if (submitButton) {
        submitButton.disabled = true;
        submitButton.textContent = "Submitting...";
      }

      // Generate one document ID so both records stay linked.
      const feedbackRef = doc(collection(db, "feedbacks"));
      const privateRef = doc(db, "feedback_private", feedbackRef.id);

      const batch = writeBatch(db);

      // Public testimonial data: no phone number is stored here.
      batch.set(feedbackRef, {
        customerName,
        serviceType,
        feedbackText,
        rating,
        status: "pending",
        active: false,
        createdAt: serverTimestamp()
      });

      // Private contact information: admin access only.
      batch.set(privateRef, {
        phone,
        createdAt: serverTimestamp()
      });

      await batch.commit();

      // Record GA4 event only after successful Firestore submission.
      trackAnalyticsEvent("feedback_submit", {
        service_type: serviceType,
        rating: rating
      });

      form.reset();
      rating = 0;
      updateStars();

      showMessage(
        "success",
        "Thank you for your feedback! Your submission has been received and will be reviewed by our team before appearing on the website."
      );

    } catch (error) {
      console.error("Feedback submission failed:", error);

      showMessage(
        "danger",
        "We could not submit your feedback right now. Please try again."
      );

    } finally {
      isSubmitting = false;

      if (submitButton) {
        submitButton.disabled = false;
        submitButton.textContent =
          originalButtonText || "Submit Feedback";
      }
    }
  });
});
