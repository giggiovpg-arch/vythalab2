"""Core shared infrastructure for the VythaLab backend.

This package centralizes the MongoDB client, authentication dependency,
logging and small cross-cutting helpers so individual router modules can
import them without circular references back into server.py.
"""
