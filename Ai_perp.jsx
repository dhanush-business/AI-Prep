import React, { useState, useEffect, useRef, useCallback } from 'react';
import { initializeApp } from 'firebase/app';
import { getAuth, signInAnonymously, signInWithCustomToken, onAuthStateChanged } from 'firebase/auth';
import { getFirestore, collection, addDoc, query, onSnapshot, serverTimestamp, doc, setDoc, getDocs, orderBy } from 'firebase/firestore';

// Reusable MessageBox Component
const MessageBox = ({ message, onClose }) => {
  return (
    <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50 p-4">
      <div className="bg-white p-6 rounded-lg shadow-xl text-center max-w-sm w-full">
        <p className="text-lg font-semibold mb-4 text-gray-800">{message}</p>
        <button
          className="py-2 px-4 bg-blue-500 text-white rounded-md hover:bg-blue-600 transition-colors duration-200"
          onClick={onClose}
        >
          OK
        </button>
      </div>
    </div>
  );
};

// Real useSpeechRecognition hook using Web Speech API
const useSpeechRecognition = () => {
  const [transcript, setTranscript] = useState('');
  const [listening, setListening] = useState(false);
  const [speechError, setSpeechError] = useState(null);
  const recognitionRef = useRef(null);

  useEffect(() => {
    const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SpeechRecognition) {
      setSpeechError("Web Speech API is not supported in this browser.");
      return;
    }

    recognitionRef.current = new SpeechRecognition();
    recognitionRef.current.continuous = true;
    recognitionRef.current.interimResults = true;

    recognitionRef.current.onresult = (event) => {
      let interimTranscript = '';
      let finalTranscript = '';

      for (let i = event.resultIndex; i < event.results.length; ++i) {
        if (event.results[i].isFinal) {
          finalTranscript += event.results[i][0].transcript;
        } else {
          interimTranscript += event.results[i][0].transcript;
        }
      }
      setTranscript(finalTranscript + interimTranscript);
    };

    recognitionRef.current.onstart = () => {
      setListening(true);
      setSpeechError(null);
      console.log('Speech recognition started');
    };

    recognitionRef.current.onend = () => {
      setListening(false);
      console.log('Speech recognition ended');
    };

    recognitionRef.current.onerror = (event) => {
      console.error('Speech recognition error', event.error);
      setListening(false);
      if (event.error === 'not-allowed') {
        setSpeechError("Microphone access denied. Please allow microphone permissions in your browser settings to use speech recognition.");
      } else {
        setSpeechError(`Speech recognition error: ${event.error}`);
      }
    };

    return () => {
      if (recognitionRef.current) {
        recognitionRef.current.stop();
      }
    };
  }, []);

  const startListening = () => {
    if (recognitionRef.current) {
      setTranscript('');
      setSpeechError(null);
      try {
        recognitionRef.current.start();
      } catch(e) {
        // Handle cases where it's already started
        console.warn("Speech recognition already started.", e);
      }
    }
  };

  const stopListening = () => {
    if (recognitionRef.current) {
      try {
        recognitionRef.current.stop();
      } catch (e) {
        console.warn("Speech recognition could not be stopped.", e);
      }
    }
  };

  return { transcript, listening, startListening, stopListening, speechError, setTranscript };
};


// InterviewSession component
const InterviewSession = ({ interviewQuestionsList, currentQuestionIndex, onNavigateQuestion, onNewInterview, company, role, experience, isDailyChallengeActive, updateStreak, onFeedbackReceived, onFinishModule }) => {
  const [isRecording, setIsRecording] = useState(false);
  const [isStoppedRecording, setIsStoppedRecording] = useState(false);
  const [userResponse, setUserResponse] = useState('');
  const [feedback, setFeedback] = useState(null);
  const [isLoadingFeedback, setIsLoadingFeedback] = useState(false);
  const [error, setError] = useState(null);
  const [isSpeakingQuestion, setIsSpeakingQuestion] = useState(false);
  const [refinementSuggestions, setRefinementSuggestions] = useState(null);
  const [isLoadingRefinement, setIsLoadingRefinement] = useState(false);
  const [overallPerformanceSummary, setOverallPerformanceSummary] = useState(null);
  const [isLoadingSummary, setIsLoadingSummary] = useState(false);
  const [quickTip, setQuickTip] = useState(null);
  const [isLoadingTip, setIsLoadingTip] = useState(false);
  const speechUtteranceRef = useRef(null);
  const [followUpQuestion, setFollowUpQuestion] = useState(null);
  const [isLoadingFollowUp, setIsLoadingFollowUp] = useState(false);

  const { transcript, listening, startListening, stopListening, speechError, setTranscript } = useSpeechRecognition();

  const currentQuestionData = interviewQuestionsList[currentQuestionIndex];
  const interviewQuestion = currentQuestionData?.question || '';
  const hrIntent = currentQuestionData?.hrIntent || '';
  const isLastQuestion = currentQuestionIndex === interviewQuestionsList.length - 1;
  const isUiLocked = isRecording || isSpeakingQuestion || isLoadingFeedback || isLoadingRefinement || isLoadingSummary || isLoadingTip || isLoadingFollowUp;

  useEffect(() => {
    setFeedback(null);
    setRefinementSuggestions(null);
    setOverallPerformanceSummary(null);
    setUserResponse('');
    setTranscript('');
    setIsRecording(false);
    setIsStoppedRecording(false);
    setError(null);
    setQuickTip(null);
    setFollowUpQuestion(null);
    if (window.speechSynthesis && speechUtteranceRef.current) {
      window.speechSynthesis.cancel();
    }
    if (interviewQuestion) {
      speakText(interviewQuestion);
    }
  }, [currentQuestionIndex, interviewQuestion, setTranscript]);

  useEffect(() => {
    if (speechError) {
      setError(speechError);
    }
  }, [speechError]);

  const speakText = (text) => {
    if ('speechSynthesis' in window) {
      if (speechUtteranceRef.current) {
        window.speechSynthesis.cancel();
      }
      const utterance = new SpeechSynthesisUtterance(text);
      utterance.lang = 'en-US';
      utterance.onstart = () => setIsSpeakingQuestion(true);
      utterance.onend = () => setIsSpeakingQuestion(false);
      utterance.onerror = (event) => {
        console.error('SpeechSynthesisUtterance.onerror', event);
        setIsSpeakingQuestion(false);
        setError("Text-to-speech error. Please try again.");
      };
      window.speechSynthesis.speak(utterance);
      speechUtteranceRef.current = utterance;
    } else {
      setError("Text-to-speech is not supported in your browser.");
    }
  };

  useEffect(() => {
    return () => {
      if (window.speechSynthesis && speechUtteranceRef.current) {
        window.speechSynthesis.cancel();
      }
    };
  }, []);

  useEffect(() => {
    if (listening) {
      setUserResponse(transcript);
    }
  }, [transcript, listening]);

  const handleStartSpeaking = () => {
    if (window.speechSynthesis && speechUtteranceRef.current) {
      window.speechSynthesis.cancel();
    }
    setFeedback(null);
    setError(null);
    setUserResponse('');
    setTranscript('');
    setRefinementSuggestions(null);
    setOverallPerformanceSummary(null);
    setQuickTip(null);
    setFollowUpQuestion(null);
    setIsRecording(true);
    setIsStoppedRecording(false);
    startListening();
  };

  const handleStopSpeaking = () => {
    setIsRecording(false);
    setIsStoppedRecording(true);
    stopListening();
    setUserResponse(transcript);
  };

  const handleGetFeedback = async () => {
    if (userResponse.trim() === '') {
      setError("Please speak into the microphone to provide a response before getting feedback.");
      return;
    }
    setIsLoadingFeedback(true);
    setError(null);
    setRefinementSuggestions(null);
    setOverallPerformanceSummary(null);
    try {
      const prompt = `You are an HR interviewer. Analyze the following interview response for a candidate applying for a ${experience || 'general'} ${role || 'candidate'} position ${company ? `at ${company}` : ''}. Focus on clarity, structure (e.g., STAR method), relevance to the role, and overall effectiveness. Provide a concise summary of strengths, areas for improvement, and a suggested overall score out of 10.

Interview Question: "${interviewQuestion}"
Candidate Response: "${userResponse}"

Please format the response as a JSON object with the following structure:
{
  "overallScore": number,
  "summary": string,
  "strengths": string[],
  "improvements": string[],
  "suggestedAnswer": string
}`;
      const payload = {
        contents: [{ role: "user", parts: [{ text: prompt }] }],
        generationConfig: {
          responseMimeType: "application/json",
          responseSchema: {
            type: "OBJECT",
            properties: {
              "overallScore": { "type": "NUMBER" },
              "summary": { "type": "STRING" },
              "strengths": { "type": "ARRAY", "items": { "type": "STRING" } },
              "improvements": { "type": "ARRAY", "items": { "type": "STRING" } },
              "suggestedAnswer": { "type": "STRING" }
            },
            "propertyOrdering": ["overallScore", "summary", "strengths", "improvements", "suggestedAnswer"]
          }
        }
      };
      const apiKey = "";
      const apiUrl = `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash-preview-05-20:generateContent?key=${apiKey}`;
      const response = await fetch(apiUrl, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) });
      const result = await response.json();
      if (result.candidates?.[0]?.content?.parts?.[0]?.text) {
        const jsonString = result.candidates[0].content.parts[0].text;
        const parsedFeedback = JSON.parse(jsonString);
        setFeedback(parsedFeedback);
        onFeedbackReceived(currentQuestionIndex, { question: interviewQuestion, hrIntent: hrIntent, userResponse: userResponse, feedback: parsedFeedback });
        if (isDailyChallengeActive) {
          updateStreak();
        }
      } else {
        setError("Failed to get a valid response from the AI. Please try again.");
        console.error("AI response structure unexpected:", result);
      }
    } catch (err) {
      setError("An error occurred while analyzing your response. Please try again.");
      console.error("Error fetching AI feedback:", err);
    } finally {
      setIsLoadingFeedback(false);
    }
  };

  const handleRefineAnswer = async () => {
    if (!userResponse.trim()) {
      setError("Please provide an answer before refining.");
      return;
    }
    setIsLoadingRefinement(true);
    setError(null);
    setRefinementSuggestions(null);
    try {
      const prompt = `Based on the following interview question, the candidate's response, and any available initial feedback, provide specific and actionable suggestions to refine the candidate's answer. Focus on improving clarity, structure, and relevance.

Interview Question: "${interviewQuestion}"
Candidate Response: "${userResponse}"
${feedback ? `Initial Feedback: ${JSON.stringify(feedback)}` : ''}

Please provide 3-5 bullet points of actionable advice. Format the response as a JSON object with a single key "refinementSuggestions" which is an array of strings.`;
      const payload = {
        contents: [{ role: "user", parts: [{ text: prompt }] }],
        generationConfig: {
          responseMimeType: "application/json",
          responseSchema: {
            type: "OBJECT",
            properties: { "refinementSuggestions": { "type": "ARRAY", "items": { "type": "STRING" } } }
          }
        }
      };
      const apiKey = "";
      const apiUrl = `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash-preview-05-20:generateContent?key=${apiKey}`;
      const response = await fetch(apiUrl, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) });
      const result = await response.json();
      if (result.candidates?.[0]?.content?.parts?.[0]?.text) {
        const jsonString = result.candidates[0].content.parts[0].text;
        const parsedSuggestions = JSON.parse(jsonString);
        setRefinementSuggestions(parsedSuggestions.refinementSuggestions);
      } else {
        setError("Failed to get refinement suggestions from the AI. Please try again.");
        console.error("AI refinement response structure unexpected:", result);
      }
    } catch (err) {
      setError("An error occurred while getting refinement suggestions. Please try again.");
      console.error("Error fetching AI refinement:", err);
    } finally {
      setIsLoadingRefinement(false);
    }
  };

  const handleSummarizePerformance = async () => {
    if (!feedback) {
      setError("Please get feedback first before summarizing performance.");
      return;
    }
    setIsLoadingSummary(true);
    setError(null);
    setOverallPerformanceSummary(null);
    try {
      const prompt = `Based on the following interview question, the candidate's response, and the provided detailed feedback, provide a concise overall summary of the candidate's performance for this specific question. Highlight key takeaways and overall impression.

Interview Question: "${interviewQuestion}"
Candidate Response: "${userResponse}"
Detailed Feedback: ${JSON.stringify(feedback)}

Please provide the summary as a single string.`;
      const payload = { contents: [{ role: "user", parts: [{ text: prompt }] }] };
      const apiKey = "";
      const apiUrl = `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash-preview-05-20:generateContent?key=${apiKey}`;
      const response = await fetch(apiUrl, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) });
      const result = await response.json();
      if (result.candidates?.[0]?.content?.parts?.[0]?.text) {
        setOverallPerformanceSummary(result.candidates[0].content.parts[0].text);
      } else {
        setError("Failed to get performance summary from the AI. Please try again.");
        console.error("AI summary response structure unexpected:", result);
      }
    } catch (err) {
      setError("An error occurred while getting performance summary. Please try again.");
      console.error("Error fetching AI summary:", err);
    } finally {
      setIsLoadingSummary(false);
    }
  };

  const handleGetQuickTip = async () => {
    setIsLoadingTip(true);
    setError(null);
    setQuickTip(null);
    try {
      const prompt = `Provide a concise, actionable tip (1-2 sentences) on how to effectively answer the following interview question. Focus on a key strategy or what the interviewer is looking for.

Interview Question: "${interviewQuestion}"
HR Intent: "${hrIntent}"

Please provide the tip as a single string.`;
      const payload = { contents: [{ role: "user", parts: [{ text: prompt }] }] };
      const apiKey = "";
      const apiUrl = `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash-preview-05-20:generateContent?key=${apiKey}`;
      const response = await fetch(apiUrl, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) });
      const result = await response.json();
      if (result.candidates?.[0]?.content?.parts?.[0]?.text) {
        setQuickTip(result.candidates[0].content.parts[0].text);
      } else {
        setError("Failed to get quick tip from the AI. Please try again.");
        console.error("AI tip response structure unexpected:", result);
      }
    } catch (err) {
      setError("An error occurred while getting the quick tip. Please try again.");
      console.error("Error fetching AI tip:", err);
    } finally {
      setIsLoadingTip(false);
    }
  };

  const handleGetFollowUp = async () => {
    if (!userResponse || !feedback) {
      setError("Please get initial feedback before generating a follow-up question.");
      return;
    }
    setIsLoadingFollowUp(true);
    setError(null);
    setFollowUpQuestion(null);
    try {
      const prompt = `You are an expert HR interviewer conducting a follow-up interview. You have just heard the candidate's response to a question and have some initial thoughts on their answer. Based on all this context, ask one logical and relevant follow-up question. The follow-up should dig deeper into their response, challenge them slightly, or ask for more specific examples. Do not repeat the original question. Keep the question concise.

Original Interview Question: "${interviewQuestion}"
Candidate's Response: "${userResponse}"
Your Initial Feedback on the Response: ${JSON.stringify(feedback)}

Please format your response as a JSON object with a single key "followUpQuestion".`;
      const payload = {
        contents: [{ role: "user", parts: [{ text: prompt }] }],
        generationConfig: {
          responseMimeType: "application/json",
          responseSchema: { type: "OBJECT", properties: { "followUpQuestion": { "type": "STRING" } } }
        }
      };
      const apiKey = "";
      const apiUrl = `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash-preview-05-20:generateContent?key=${apiKey}`;
      const response = await fetch(apiUrl, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) });
      const result = await response.json();
      if (result.candidates?.[0]?.content?.parts?.[0]?.text) {
        const jsonString = result.candidates[0].content.parts[0].text;
        const parsedFollowUp = JSON.parse(jsonString);
        setFollowUpQuestion(parsedFollowUp.followUpQuestion);
      } else {
        setError("Failed to generate a follow-up question. Please try again.");
        console.error("AI follow-up response unexpected:", result);
      }
    } catch (err) {
      setError("An error occurred while generating the follow-up question.");
      console.error("Error fetching AI follow-up:", err);
    } finally {
      setIsLoadingFollowUp(false);
    }
  };
  
  return (
    <div className="flex flex-col items-center justify-center min-h-screen bg-gradient-to-br from-blue-50 to-indigo-100 p-4 font-inter">
      {error && <MessageBox message={error} onClose={() => setError(null)} />}
      <div className="bg-white shadow-2xl rounded-3xl p-8 max-w-4xl w-full text-left transform transition-all duration-300 ease-in-out hover:scale-[1.01]">
        {/* Question Card */}
        <div className="bg-white p-6 rounded-2xl shadow-lg mb-6 border border-gray-200">
          <div className="flex justify-between items-center mb-3">
            <h2 className="text-2xl font-bold text-gray-800">Question {currentQuestionIndex + 1} of {interviewQuestionsList.length}:</h2>
            <div className="flex gap-2">
              <button onClick={() => speakText(interviewQuestion)} className="p-3 rounded-full bg-blue-50 hover:bg-blue-100 text-blue-700 flex items-center justify-center transition-all duration-300 ease-in-out shadow-md hover:shadow-lg" title="Listen to the question" disabled={isSpeakingQuestion}>
                <svg xmlns="http://www.w3.org/2000/svg" className={`h-6 w-6 ${isSpeakingQuestion ? 'animate-pulse' : ''}`} viewBox="0 0 20 20" fill="currentColor"><path d="M10 3a1 1 0 00-1 1v6a1 1 0 102 0V4a1 1 0 00-1-1z" /><path fillRule="evenodd" d="M9 15.616V17a1 1 0 102 0v-1.384A7.001 7.001 0 0017 10a1 1 0 10-2 0 5 5 0 01-5 5v.616A3.001 3.001 0 017 14V4a1 1 0 10-2 0v10a7.001 7.001 0 004 5.616z" clipRule="evenodd" /></svg>
              </button>
              <button onClick={handleGetQuickTip} className={`py-2 px-4 rounded-full font-semibold shadow-md transition-all duration-300 ease-in-out flex items-center justify-center gap-2 ${isLoadingTip ? 'bg-gray-400 cursor-not-allowed' : 'bg-gradient-to-r from-teal-500 to-teal-600 hover:from-teal-600 hover:to-teal-700'} text-white focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-teal-400 transform hover:scale-105`} disabled={isUiLocked} title="Get a quick tip for this question">
                {isLoadingTip ? 'Getting Tip...' : 'Quick Tip ✨'}
              </button>
            </div>
          </div>
          <p className="text-xl text-gray-700 font-medium leading-relaxed">{interviewQuestion}</p>
          {quickTip && (<div className="mt-4 p-3 bg-teal-50 rounded-lg border border-teal-200 text-teal-800 shadow-inner"><p className="font-semibold">💡 Tip:</p><p>{quickTip}</p></div>)}
          {isRecording && (<p className="text-purple-600 italic mt-3 text-lg flex items-center"><span className="inline-block w-3 h-3 bg-purple-600 rounded-full mr-2 animate-pulse"></span>Speaking...</p>)}
          {hrIntent && (<div className="mt-5 p-4 bg-gray-50 rounded-lg border border-gray-200 shadow-inner"><p className="text-sm font-semibold text-gray-700 mb-1">Interviewer's Goal:</p><p className="text-base text-gray-600">{hrIntent}</p></div>)}
        </div>

        {/* Your Answer Section */}
        <div className="bg-white p-6 rounded-2xl shadow-lg mb-6 border border-gray-200">
          <h2 className="text-2xl font-bold text-gray-800 mb-4">Your Answer:</h2>
          <p className="text-gray-600 mb-5 text-lg">Click 'Start Speaking' to record your answer.</p>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 mb-6">
            <button onClick={handleStartSpeaking} className={`py-3 px-6 rounded-full font-semibold shadow-md transition-all duration-300 ease-in-out flex items-center justify-center gap-2 ${isRecording ? 'bg-gray-400 cursor-not-allowed' : 'bg-gradient-to-r from-green-500 to-green-600 hover:from-green-600 hover:to-green-700'} text-white focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-green-400 transform hover:scale-105`} disabled={isUiLocked}>
              <svg xmlns="http://www.w3.org/2000/svg" className="h-5 w-5" viewBox="0 0 20 20" fill="currentColor"><path fillRule="evenodd" d="M7 4a3 3 0 016 0v4a3 3 0 11-6 0V4zm4 10.93A7.001 7.001 0 0017 8a1 1 0 10-2 0 5 5 0 01-5 5v1.071a.75.75 0 001.5 0V14a1 1 0 102 0v-.069A8.999 8.001 0 0113 18.93V20a1 1 0 102 0v-1.07A9.001 9.001 0 0011 2a1 1 0 10-2 0 7.001 7.001 0 004 6.93V8a1 1 0 10-2 0v.069A8.999 8.001 0 017 18.93V20a1 1 0 102 0v-1.07A7.001 7.001 0 007 14.93z" clipRule="evenodd" /></svg>
              Start Speaking
            </button>
            <button onClick={handleStopSpeaking} className={`py-3 px-6 rounded-full font-semibold shadow-md transition-all duration-300 ease-in-out flex items-center justify-center gap-2 ${!isRecording ? 'bg-gray-400 cursor-not-allowed' : 'bg-gradient-to-r from-red-500 to-red-600 hover:from-red-600 hover:to-red-700'} text-white focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-red-400 transform hover:scale-105`} disabled={!isRecording || isUiLocked}>
              <svg xmlns="http://www.w3.org/2000/svg" className="h-5 w-5" viewBox="0 0 20 20" fill="currentColor"><path fillRule="evenodd" d="M10 18a8 8 0 100-16 8 8 0 000 16zM8.707 7.293a1 1 0 00-1.414 1.414L8.586 10l-1.293 1.293a1 1 0 101.414 1.414L10 11.414l1.293 1.293a1 1 0 001.414-1.414L11.414 10l1.293-1.293a1 1 0 00-1.414-1.414L10 8.586 8.707 7.293z" clipRule="evenodd" /></svg>
              Stop Speaking
            </button>
            <button onClick={handleGetFeedback} className={`py-3 px-6 rounded-full font-semibold shadow-md transition-all duration-300 ease-in-out flex items-center justify-center gap-2 ${isUiLocked || !isStoppedRecording || userResponse.trim() === '' ? 'bg-gray-400 cursor-not-allowed' : 'bg-gradient-to-r from-blue-500 to-blue-600 hover:from-blue-600 hover:to-blue-700'} text-white focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-blue-400 transform hover:scale-105`} disabled={isUiLocked || !isStoppedRecording || userResponse.trim() === ''}>
              {isLoadingFeedback ? 'Analyzing...' : 'Get AI Feedback'}
            </button>
          </div>
          <div className="bg-blue-50 p-4 rounded-lg min-h-[80px] max-h-[200px] overflow-y-auto border border-blue-200 flex flex-col justify-center items-center text-gray-800 text-lg font-medium shadow-inner">
            <p className="text-center w-full">{userResponse || "Your transcribed response will appear here."}</p>
          </div>
        </div>
        
        {isStoppedRecording && userResponse.trim() !== '' && (
          <div className="bg-white p-6 rounded-2xl shadow-lg mb-6 border border-gray-200">
            <h2 className="text-2xl font-bold text-gray-800 mb-4">✨ Refine Your Answer:</h2>
            <button onClick={handleRefineAnswer} className={`py-3 px-6 rounded-full font-semibold shadow-md transition-all duration-300 ease-in-out ${isLoadingRefinement ? 'bg-gray-400 cursor-not-allowed' : 'bg-gradient-to-r from-purple-500 to-purple-600 hover:from-purple-600 hover:to-purple-700'} text-white focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-purple-500 transform hover:scale-105`} disabled={isUiLocked || !userResponse.trim()}>
              {isLoadingRefinement ? 'Generating Refinement...' : 'Refine Answer'}
            </button>
          </div>
        )}

        {feedback && (
          <div className="mt-8 text-left bg-white p-6 rounded-2xl shadow-lg border border-gray-200">
            <h2 className="text-2xl font-bold text-gray-800 mb-4">AI Feedback</h2>
            <div className="bg-green-50 p-6 rounded-lg border border-green-200 shadow-inner">
              <p className="text-lg font-semibold text-green-700 mb-2">Overall Score: <span className="text-green-800">{feedback.overallScore}/10</span></p>
              <p className="text-gray-700 mb-4 leading-relaxed">{feedback.summary}</p>
              <h3 className="text-xl font-semibold text-gray-800 mb-2">Strengths:</h3>
              <ul className="list-disc list-inside text-gray-700 mb-4 space-y-1">{feedback.strengths.map((s, index) => (<li key={index}>{s}</li>))}</ul>
              <h3 className="text-xl font-semibold text-gray-800 mb-2">Areas for Improvement:</h3>
              <ul className="list-disc list-inside text-gray-700 mb-4 space-y-1">{feedback.improvements.map((i, index) => (<li key={index}>{i}</li>))}</ul>
              <h3 className="text-xl font-semibold text-gray-800 mb-2">Suggested Answer:</h3>
              <p className="text-gray-700 italic bg-gray-50 p-3 rounded-md border border-gray-200 shadow-inner leading-relaxed">{feedback.suggestedAnswer}</p>
            </div>
            <button onClick={handleSummarizePerformance} className={`mt-6 py-3 px-8 text-lg font-semibold rounded-full shadow-md transition-all duration-300 ease-in-out flex items-center justify-center gap-2 ${isLoadingSummary ? 'bg-gray-400 cursor-not-allowed' : 'bg-gradient-to-r from-pink-500 to-pink-600 hover:from-pink-600 hover:to-pink-700'} text-white focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-pink-500 transform hover:scale-105`} disabled={isUiLocked}>
              {isLoadingSummary ? 'Summarizing...' : 'Summarize Performance ✨'}
            </button>
            <div className="mt-6 border-t pt-6">
              <h3 className="text-xl font-bold text-gray-800 mb-4">Next Level Practice:</h3>
              <p className="text-gray-600 mb-4">A real interview is a conversation. See what the interviewer might ask next based on your answer.</p>
              <button onClick={handleGetFollowUp} disabled={isUiLocked || !!followUpQuestion} className={`py-3 px-6 rounded-full font-semibold shadow-md transition-all duration-300 ease-in-out flex items-center justify-center gap-2 ${isUiLocked || followUpQuestion ? 'bg-gray-400 cursor-not-allowed' : 'bg-gradient-to-r from-orange-500 to-orange-600 hover:from-orange-600 hover:to-orange-700'} text-white focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-orange-500 transform hover:scale-105`}>
                {isLoadingFollowUp ? 'Generating...' : '✨ Get Follow-up Question'}
              </button>
            </div>
          </div>
        )}

        {followUpQuestion && (
          <div className="mt-8 text-left bg-purple-50 p-6 rounded-2xl shadow-lg border border-purple-200">
            <h3 className="text-2xl font-bold text-purple-800 mb-3">Follow-up Question:</h3>
            <p className="text-xl text-gray-700 font-medium leading-relaxed">{followUpQuestion}</p>
            <p className="text-sm text-gray-500 mt-4 italic">Consider how you would answer this to provide a more complete picture of your skills and experience.</p>
          </div>
        )}

        {refinementSuggestions && (
          <div className="mt-8 text-left bg-white p-6 rounded-2xl shadow-lg border border-gray-200">
            <h2 className="text-2xl font-bold text-gray-800 mb-4">Refinement Suggestions:</h2>
            <div className="bg-yellow-50 p-6 rounded-lg border border-yellow-200 shadow-inner">
              <ul className="list-disc list-inside text-gray-700 space-y-1">{refinementSuggestions.map((suggestion, index) => (<li key={index}>{suggestion}</li>))}</ul>
            </div>
          </div>
        )}
        
        {overallPerformanceSummary && (
          <div className="mt-8 text-left bg-white p-6 rounded-2xl shadow-lg border border-gray-200">
            <h2 className="text-2xl font-bold text-gray-800 mb-4">Overall Performance Summary:</h2>
            <div className="bg-blue-50 p-6 rounded-lg border border-blue-200 shadow-inner"><p className="text-gray-700 leading-relaxed">{overallPerformanceSummary}</p></div>
          </div>
        )}

        <div className="mt-6 flex justify-between gap-4">
          {!isDailyChallengeActive && (<button onClick={() => onNavigateQuestion(-1)} disabled={currentQuestionIndex === 0} className="py-3 px-6 bg-gray-500 hover:bg-gray-600 text-white font-semibold rounded-full shadow-md transition-all duration-300 ease-in-out focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-gray-400 transform hover:scale-105 flex items-center gap-2 disabled:opacity-50 disabled:cursor-not-allowed"><svg xmlns="http://www.w3.org/2000/svg" className="h-5 w-5" viewBox="0 0 20 20" fill="currentColor"><path fillRule="evenodd" d="M12.707 5.293a1 1 0 010 1.414L9.414 10l3.293 3.293a1 1 0 01-1.414 1.414l-4-4a1 1 0 010-1.414l4-4a1 1 0 011.414 0z" clipRule="evenodd" /></svg>Previous</button>)}
          {isDailyChallengeActive ? (<button onClick={onNewInterview} disabled={!feedback} className={`py-3 px-6 font-semibold rounded-full shadow-md transition-all duration-300 ease-in-out focus:outline-none focus:ring-2 focus:ring-offset-2 transform hover:scale-105 ${feedback ? 'bg-blue-600 hover:bg-blue-700 text-white focus:ring-blue-500' : 'bg-gray-400 cursor-not-allowed text-white'}`}>Back to Modules</button>) : (<button onClick={isLastQuestion ? onFinishModule : () => onNavigateQuestion(1)} disabled={!feedback && isLastQuestion} className={`py-3 px-6 font-semibold rounded-full shadow-md transition-all duration-300 ease-in-out focus:outline-none focus:ring-2 focus:ring-offset-2 transform hover:scale-105 flex items-center gap-2 ${isLastQuestion && feedback ? 'bg-gradient-to-r from-green-500 to-green-600 hover:from-green-600 hover:to-green-700 text-white focus:ring-green-500' : isLastQuestion ? 'bg-gray-400 cursor-not-allowed text-white' : 'bg-blue-600 hover:bg-blue-700 text-white focus:ring-blue-500'}`}>{isLastQuestion ? 'Finish Module & Get Summary' : 'Next Question'}{!isLastQuestion && (<svg xmlns="http://www.w3.org/2000/svg" className="h-5 w-5" viewBox="0 0 20 20" fill="currentColor"><path fillRule="evenodd" d="M7.293 14.707a1 1 0 010-1.414L10.586 10 7.293 6.707a1 1 0 011.414-1.414l4 4a1 1 0 010 1.414l-4 4a1 1 0 01-1.414 0z" clipRule="evenodd" /></svg>)}</button>)}
        </div>
        {!isDailyChallengeActive && (<button onClick={onNewInterview} className="mt-6 w-full py-3 px-8 bg-gradient-to-r from-gray-500 to-gray-600 hover:from-gray-600 hover:to-gray-700 text-white font-semibold rounded-full shadow-md transition-all duration-300 ease-in-out focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-gray-400 transform hover:scale-105">Back to Modules</button>)}
      </div>
    </div>
  );
};

// Module Card Component
const ModuleCard = ({ title, description, questionsCount, bgColor, onClick }) => (
  <div onClick={onClick} className={`w-full p-6 rounded-2xl shadow-xl cursor-pointer transform transition-transform duration-200 hover:scale-105 ${bgColor} text-white flex flex-col justify-between items-start text-left`} style={{ minHeight: '150px' }}>
    <div>
      <h2 className="text-2xl font-bold mb-2">{title}</h2>
      <p className="text-base opacity-90">{description}</p>
    </div>
    {questionsCount && (<p className="text-lg font-semibold mt-4 self-end">{questionsCount}</p>)}
  </div>
);

// OverallModuleSummary Component
const OverallModuleSummary = ({ summaryData, onBackToModules, isLoading }) => {
    if (isLoading) {
        return (
            <div className="flex flex-col items-center justify-center min-h-screen bg-gray-100 p-4 font-inter">
                <div className="bg-white shadow-lg rounded-xl p-8 max-w-4xl w-full text-center">
                    <h1 className="text-3xl font-bold text-gray-800 mb-6">Generating Your Performance Summary...</h1>
                    <div className="animate-spin rounded-full h-16 w-16 border-t-4 border-b-4 border-blue-500 mx-auto"></div>
                    <p className="mt-6 text-lg text-gray-600">The AI is analyzing your answers to provide a comprehensive summary.</p>
                </div>
            </div>
        );
    }

    if (!summaryData) {
        return (
            <div className="flex flex-col items-center justify-center min-h-screen bg-gray-100 p-4 font-inter">
                <div className="bg-white shadow-lg rounded-xl p-8 max-w-4xl w-full text-center">
                    <h1 className="text-3xl font-bold text-gray-800 mb-6">No Summary Available</h1>
                    <p className="text-lg text-gray-600 mb-6">Something went wrong, and we couldn't generate your summary.</p>
                    <button onClick={onBackToModules} className="py-3 px-8 text-lg font-semibold rounded-full shadow-md bg-gray-600 text-white hover:bg-gray-700">Back to Modules</button>
                </div>
            </div>
        );
    }

    return (
        <div className="flex flex-col items-center justify-center min-h-screen bg-gray-100 p-4 font-inter">
            <div className="bg-white shadow-lg rounded-xl p-8 max-w-4xl w-full text-left">
                <h1 className="text-3xl font-bold text-gray-800 mb-2">Module Performance Summary</h1>
                <p className="text-lg text-gray-500 mb-6">{summaryData.moduleTitle}</p>

                <div className="bg-blue-50 p-6 rounded-lg border border-blue-200 mb-6">
                    <h2 className="text-2xl font-semibold text-gray-700 mb-3">Overall Feedback</h2>
                    <p className="text-gray-600 leading-relaxed">{summaryData.overallFeedback}</p>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-6 mb-6">
                    <div className="bg-green-50 p-6 rounded-lg border border-green-200">
                        <h2 className="text-2xl font-semibold text-gray-700 mb-3">Key Strengths 💪</h2>
                        <ul className="list-disc list-inside text-gray-600 space-y-2">
                            {summaryData.keyStrengths.map((strength, index) => <li key={index}>{strength}</li>)}
                        </ul>
                    </div>
                    <div className="bg-red-50 p-6 rounded-lg border border-red-200">
                        <h2 className="text-2xl font-semibold text-gray-700 mb-3">Top Improvement Areas 📈</h2>
                        <ul className="list-disc list-inside text-gray-600 space-y-2">
                            {summaryData.improvementAreas.map((area, index) => <li key={index}>{area}</li>)}
                        </ul>
                    </div>
                </div>

                <div className="bg-yellow-50 p-6 rounded-lg border border-yellow-200 mb-6">
                    <h2 className="text-2xl font-semibold text-gray-700 mb-3">Actionable Next Steps 🚀</h2>
                    <ul className="list-disc list-inside text-gray-600 space-y-2">
                        {summaryData.nextSteps.map((step, index) => <li key={index}>{step}</li>)}
                    </ul>
                </div>
                
                 <div className="text-center mt-8">
                    <button onClick={onBackToModules} className="py-3 px-8 text-lg font-semibold rounded-full shadow-md transition-all duration-300 ease-in-out bg-gradient-to-r from-gray-500 to-gray-600 hover:from-gray-600 hover:to-gray-700 text-white transform hover:scale-105">Back to Modules</button>
                </div>
            </div>
        </div>
    );
};

// CompanyInput Component for company-specific questions
const CompanyInput = ({ onStartCompanyInterview, onBackToModules, isLoadingQuestion, experiences }) => {
    const [company, setCompany] = useState('');
    const [role, setRole] = useState('');
    const [experience, setExperience] = useState(experiences[0]);
    const [error, setError] = useState('');

    const handleSubmit = () => {
        if (!company.trim() || !role.trim()) {
            setError('Please enter both a company and a role.');
            return;
        }
        setError('');
        onStartCompanyInterview('companySpecific', { company, role, experience });
    };

    return (
        <div className="flex flex-col items-center justify-center min-h-screen bg-gray-100 p-4 font-inter">
            {error && <MessageBox message={error} onClose={() => setError(null)} />}
            <div className="bg-white shadow-lg rounded-xl p-8 max-w-2xl w-full text-left">
                <h1 className="text-3xl font-bold text-gray-800 mb-6">🏢 Company-Specific Interview</h1>
                <p className="text-gray-600 mb-6">Enter the details below to generate questions tailored to the company, your target role, and experience level.</p>
                <div className="space-y-6">
                    <div>
                        <label htmlFor="company-name" className="block text-gray-700 text-lg font-medium mb-2">Company Name</label>
                        <input type="text" id="company-name" value={company} onChange={(e) => setCompany(e.target.value)} className="w-full p-3 border border-gray-300 rounded-md focus:ring-purple-500 focus:border-purple-500 text-lg shadow-sm" placeholder="e.g., Google" />
                    </div>
                    <div>
                        <label htmlFor="role-name" className="block text-gray-700 text-lg font-medium mb-2">Target Role</label>
                        <input type="text" id="role-name" value={role} onChange={(e) => setRole(e.target.value)} className="w-full p-3 border border-gray-300 rounded-md focus:ring-purple-500 focus:border-purple-500 text-lg shadow-sm" placeholder="e.g., Software Engineer" />
                    </div>
                    <div>
                        <label htmlFor="experience-level" className="block text-gray-700 text-lg font-medium mb-2">Experience Level</label>
                        <select id="experience-level" value={experience} onChange={(e) => setExperience(e.target.value)} className="w-full p-3 border border-gray-300 rounded-md focus:ring-purple-500 focus:border-purple-500 text-lg shadow-sm bg-white">
                            {experiences.map(level => <option key={level} value={level}>{level}</option>)}
                        </select>
                    </div>
                </div>
                <div className="flex justify-center gap-4 mt-8">
                    <button onClick={handleSubmit} disabled={isLoadingQuestion} className={`py-3 px-8 text-lg font-semibold rounded-full shadow-md transition-all duration-300 ease-in-out transform hover:scale-105 ${isLoadingQuestion ? 'bg-gray-400 cursor-not-allowed' : 'bg-gradient-to-r from-purple-500 to-purple-600 hover:from-purple-600 hover:to-purple-700'} text-white focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-purple-500`}>
                        {isLoadingQuestion ? 'Generating...' : 'Start Interview'}
                    </button>
                    <button onClick={onBackToModules} className="py-3 px-8 text-lg font-semibold rounded-full shadow-md bg-gradient-to-r from-gray-500 to-gray-600 hover:from-gray-600 hover:to-gray-700 text-white transform hover:scale-105">Back</button>
                </div>
            </div>
        </div>
    );
};

// CustomSessionInput Component
const CustomSessionInput = ({ onStartCustomInterview, onBackToModules, isLoadingQuestion }) => {
    const [role, setRole] = useState('');
    const [numQuestions, setNumQuestions] = useState(5);
    const [questionTypes, setQuestionTypes] = useState({ behavioral: true, technical: false, situational: false });
    const [error, setError] = useState('');

    const handleTypeChange = (type) => {
        setQuestionTypes(prev => ({ ...prev, [type]: !prev[type] }));
    };

    const handleSubmit = () => {
        const selectedTypes = Object.keys(questionTypes).filter(type => questionTypes[type]);
        if (selectedTypes.length === 0) {
            setError('Please select at least one question type.');
            return;
        }
        if (!role.trim()) {
            setError('Please specify a role for context.');
            return;
        }
        setError('');
        onStartCustomInterview('custom', { customTypes: selectedTypes, customNumQuestions: numQuestions, customRole: role });
    };

    return (
        <div className="flex flex-col items-center justify-center min-h-screen bg-gray-100 p-4 font-inter">
            {error && <MessageBox message={error} onClose={() => setError(null)} />}
            <div className="bg-white shadow-lg rounded-xl p-8 max-w-2xl w-full text-left">
                <h1 className="text-3xl font-bold text-gray-800 mb-6">⚙️ Custom Interview Session</h1>
                <p className="text-gray-600 mb-6">Build your own practice session by defining the role, number of questions, and topics.</p>
                <div className="space-y-6">
                    <div>
                        <label htmlFor="custom-role" className="block text-gray-700 text-lg font-medium mb-2">Role for Context</label>
                        <input type="text" id="custom-role" value={role} onChange={(e) => setRole(e.target.value)} className="w-full p-3 border border-gray-300 rounded-md focus:ring-gray-500 focus:border-gray-500 text-lg shadow-sm" placeholder="e.g., Product Manager" />
                    </div>
                    <div>
                        <label htmlFor="num-questions" className="block text-gray-700 text-lg font-medium mb-2">Number of Questions: <span className="font-bold text-gray-800">{numQuestions}</span></label>
                        <input type="range" id="num-questions" min="3" max="15" value={numQuestions} onChange={(e) => setNumQuestions(e.target.value)} className="w-full h-2 bg-gray-200 rounded-lg appearance-none cursor-pointer accent-gray-700" />
                    </div>
                    <div>
                        <label className="block text-gray-700 text-lg font-medium mb-2">Question Types</label>
                        <div className="flex flex-wrap gap-4">
                            {Object.keys(questionTypes).map(type => (
                                <button key={type} onClick={() => handleTypeChange(type)} className={`capitalize py-2 px-4 rounded-full font-semibold border-2 transition-colors ${questionTypes[type] ? 'bg-gray-700 text-white border-gray-700' : 'bg-white text-gray-700 border-gray-300 hover:bg-gray-100'}`}>
                                    {type}
                                </button>
                            ))}
                        </div>
                    </div>
                </div>
                <div className="flex justify-center gap-4 mt-8">
                    <button onClick={handleSubmit} disabled={isLoadingQuestion} className={`py-3 px-8 text-lg font-semibold rounded-full shadow-md transition-all duration-300 ease-in-out transform hover:scale-105 ${isLoadingQuestion ? 'bg-gray-400 cursor-not-allowed' : 'bg-gradient-to-r from-gray-700 to-gray-800 hover:from-gray-800 hover:to-gray-900'} text-white focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-gray-500`}>
                        {isLoadingQuestion ? 'Generating...' : 'Build & Start'}
                    </button>
                    <button onClick={onBackToModules} className="py-3 px-8 text-lg font-semibold rounded-full shadow-md bg-gradient-to-r from-gray-500 to-gray-600 hover:from-gray-600 hover:to-gray-700 text-white transform hover:scale-105">Back</button>
                </div>
            </div>
        </div>
    );
};

// SavedSummariesView Component
const SavedSummariesView = ({ onBackToModules, db, userId, isAuthReady }) => {
    const [summaries, setSummaries] = useState([]);
    const [isLoading, setIsLoading] = useState(true);
    const [error, setError] = useState(null);
    const [selectedSummary, setSelectedSummary] = useState(null);
    const appId = typeof __app_id !== 'undefined' ? __app_id : 'default-app-id';

    useEffect(() => {
        if (!isAuthReady || !db || !userId) {
            return;
        }

        const fetchSummaries = async () => {
            try {
                const summariesColRef = collection(db, `artifacts/${appId}/users/${userId}/summaries`);
                // Note: Firestore's orderBy can require a composite index if you add more filters.
                // For simplicity, we fetch and sort client-side if ordering becomes complex.
                const q = query(summariesColRef);
                const querySnapshot = await getDocs(q);
                const fetchedSummaries = querySnapshot.docs.map(doc => ({ id: doc.id, ...doc.data() }));
                // Sort by timestamp, newest first
                fetchedSummaries.sort((a, b) => (b.timestamp?.seconds || 0) - (a.timestamp?.seconds || 0));
                setSummaries(fetchedSummaries);
            } catch (err) {
                console.error("Error fetching summaries:", err);
                setError("Could not fetch your saved summaries. Please try again later.");
            } finally {
                setIsLoading(false);
            }
        };

        fetchSummaries();
    }, [isAuthReady, db, userId, appId]);
    
    if (selectedSummary) {
        return <OverallModuleSummary summaryData={selectedSummary.summaryData} isLoading={false} onBackToModules={() => setSelectedSummary(null)} />
    }

    return (
        <div className="flex flex-col items-center justify-center min-h-screen bg-gray-100 p-4 font-inter">
            <div className="bg-white shadow-lg rounded-xl p-8 max-w-4xl w-full text-left">
                <h1 className="text-3xl font-bold text-gray-800 mb-6">📚 Saved Summaries</h1>
                {isLoading && <p>Loading summaries...</p>}
                {error && <p className="text-red-500">{error}</p>}
                {!isLoading && !error && summaries.length === 0 && (
                    <p className="text-gray-600">You haven't saved any summaries yet. Complete a module to see it here!</p>
                )}
                {!isLoading && summaries.length > 0 && (
                    <div className="space-y-4">
                        {summaries.map(summary => (
                            <div key={summary.id} onClick={() => setSelectedSummary(summary)} className="bg-white p-4 rounded-lg shadow border border-gray-200 cursor-pointer hover:bg-blue-50 transition-colors">
                                <h2 className="text-xl font-semibold text-gray-800">{summary.summaryData.moduleTitle}</h2>
                                <p className="text-gray-500 text-sm">
                                    {summary.timestamp ? new Date(summary.timestamp.seconds * 1000).toLocaleString() : 'Date not available'}
                                </p>
                            </div>
                        ))}
                    </div>
                )}
                <div className="text-center mt-8">
                    <button onClick={onBackToModules} className="py-3 px-8 text-lg font-semibold rounded-full shadow-md bg-gradient-to-r from-gray-500 to-gray-600 hover:from-gray-600 hover:to-gray-700 text-white transform hover:scale-105">Back to Modules</button>
                </div>
            </div>
        </div>
    );
};

// CareerExplorerView Component
const CareerExplorerView = ({ onBackToModules, careerPaths, isLoading, error, setError, onGenerate }) => {
    const [role, setRole] = useState('');
    const [skills, setSkills] = useState('');
    const handleSubmit = () => {
        if (!role.trim() && !skills.trim()) {
            setError("Please enter a role or some key skills to explore career paths.");
            return;
        }
        onGenerate(role, skills);
    };
    return (
        <div className="flex flex-col items-center justify-center min-h-screen bg-gray-100 p-4 font-inter">
            {error && <MessageBox message={error} onClose={() => setError(null)} />}
            <div className="bg-white shadow-lg rounded-xl p-8 max-w-4xl w-full text-left">
                <h1 className="text-3xl font-bold text-gray-800 mb-6">✨ Career Path Explorer</h1>
                <p className="text-gray-600 mb-6">Enter your current (or target) role and key skills to discover potential career paths and the skills you'll need to get there.</p>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-6 mb-6">
                    <div>
                        <label htmlFor="career-role" className="block text-gray-700 text-lg font-medium mb-2">Current or Target Role:</label>
                        <input type="text" id="career-role" className="w-full p-3 border border-gray-300 rounded-md focus:ring-blue-500 focus:border-blue-500 text-lg shadow-sm" placeholder="e.g., Python Developer" value={role} onChange={(e) => setRole(e.target.value)} />
                    </div>
                    <div>
                        <label htmlFor="career-skills" className="block text-gray-700 text-lg font-medium mb-2">Your Key Skills:</label>
                        <input type="text" id="career-skills" className="w-full p-3 border border-gray-300 rounded-md focus:ring-blue-500 focus:border-blue-500 text-lg shadow-sm" placeholder="e.g., Django, SQL, AWS, Communication" value={skills} onChange={(e) => setSkills(e.target.value)} />
                    </div>
                </div>
                <div className="flex justify-center gap-4 mb-8">
                    <button onClick={handleSubmit} disabled={isLoading} className={`py-3 px-8 text-lg font-semibold rounded-full shadow-md transition-all duration-300 ease-in-out transform hover:scale-105 ${isLoading ? 'bg-gray-400 cursor-not-allowed' : 'bg-gradient-to-r from-teal-500 to-teal-600 hover:from-teal-600 hover:to-teal-700'} text-white focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-teal-500`}>
                        {isLoading ? 'Exploring...' : 'Explore Career Paths'}
                    </button>
                    <button onClick={onBackToModules} className="py-3 px-8 text-lg font-semibold rounded-full shadow-md transition-all duration-300 ease-in-out bg-gradient-to-r from-gray-500 to-gray-600 hover:from-gray-600 hover:to-gray-700 text-white focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-gray-400 transform hover:scale-105">
                        Back to Modules
                    </button>
                </div>
                {isLoading && (
                    <div className="text-center p-6">
                        <div className="animate-spin rounded-full h-12 w-12 border-t-2 border-b-2 border-teal-500 mx-auto"></div>
                        <p className="mt-4 text-lg font-semibold text-gray-700">AI is charting your course...</p>
                    </div>
                )}
                {careerPaths && (
                    <div className="space-y-6">
                        {careerPaths.map((path, index) => (
                            <div key={index} className="bg-white p-6 rounded-2xl shadow-lg border border-gray-200">
                                <h2 className="text-2xl font-bold text-gray-800 mb-3">{path.pathTitle}</h2>
                                <p className="text-gray-600 mb-4">{path.description}</p>
                                <h3 className="text-lg font-semibold text-gray-700 mb-2">Key Responsibilities:</h3>
                                <ul className="list-disc list-inside text-gray-600 mb-4 space-y-1">{path.responsibilities.map((resp, i) => <li key={i}>{resp}</li>)}</ul>
                                <h3 className="text-lg font-semibold text-gray-700 mb-2">Recommended Skills to Learn:</h3>
                                <div className="flex flex-wrap gap-2">{path.skillsToLearn.map((skill, i) => (<span key={i} className="bg-teal-100 text-teal-800 text-sm font-medium px-3 py-1 rounded-full">{skill}</span>))}</div>
                            </div>
                        ))}
                    </div>
                )}
            </div>
        </div>
    );
};

// Component for Resume and Job Description Analysis
const ResumeAnalysisInput = ({ onGenerate, onBack, isLoading }) => {
    const [jobDescription, setJobDescription] = useState('');
    const [resume, setResume] = useState('');
    const [error, setError] = useState(null);

    const handleSubmit = () => {
        if (!jobDescription.trim() || !resume.trim()) {
            setError("Please paste both the job description and your resume.");
            return;
        }
        setError(null);
        onGenerate(jobDescription, resume);
    };

    return (
        <div className="flex flex-col items-center justify-center min-h-screen bg-gray-100 p-4 font-inter">
            {error && <MessageBox message={error} onClose={() => setError(null)} />}
            <div className="bg-white shadow-lg rounded-xl p-8 max-w-4xl w-full text-left">
                <h1 className="text-3xl font-bold text-gray-800 mb-6">📄 Resume-Based Interview</h1>
                <p className="text-gray-600 mb-6">Paste the job description and your resume below to get a tailored set of interview questions.</p>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-6 mb-6">
                    <div>
                        <label htmlFor="job-desc" className="block text-gray-700 text-lg font-medium mb-2">Job Description</label>
                        <textarea id="job-desc" rows="12" className="w-full p-3 border border-gray-300 rounded-md focus:ring-blue-500 focus:border-blue-500 text-sm shadow-sm" placeholder="Paste the full job description here..." value={jobDescription} onChange={(e) => setJobDescription(e.target.value)}></textarea>
                    </div>
                    <div>
                        <label htmlFor="resume-text" className="block text-gray-700 text-lg font-medium mb-2">Your Resume</label>
                        <textarea id="resume-text" rows="12" className="w-full p-3 border border-gray-300 rounded-md focus:ring-blue-500 focus:border-blue-500 text-sm shadow-sm" placeholder="Paste your resume text here..." value={resume} onChange={(e) => setResume(e.target.value)}></textarea>
                    </div>
                </div>

                <div className="flex justify-center gap-4">
                    <button onClick={handleSubmit} disabled={isLoading} className={`py-3 px-8 text-lg font-semibold rounded-full shadow-md transition-all duration-300 ease-in-out transform hover:scale-105 ${isLoading ? 'bg-gray-400 cursor-not-allowed' : 'bg-gradient-to-r from-purple-500 to-purple-600 hover:from-purple-600 hover:to-purple-700'} text-white focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-purple-500`}>
                        {isLoading ? 'Analyzing...' : 'Generate Tailored Questions'}
                    </button>
                    <button onClick={onBack} className="py-3 px-8 text-lg font-semibold rounded-full shadow-md transition-all duration-300 ease-in-out bg-gradient-to-r from-gray-500 to-gray-600 hover:from-gray-600 hover:to-gray-700 text-white focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-gray-400 transform hover:scale-105">
                        Back to Modules
                    </button>
                </div>
            </div>
        </div>
    );
};

// Component for Company Research Briefing
const CompanyResearchView = ({ onBack, onGenerate, briefing, isLoading, error, setError }) => {
    const [companyName, setCompanyName] = useState('');

    const handleSubmit = () => {
        if (!companyName.trim()) {
            setError("Please enter a company name.");
            return;
        }
        setError(null);
        onGenerate(companyName);
    };

    return (
        <div className="flex flex-col items-center min-h-screen bg-gray-100 p-4 font-inter">
            <div className="bg-white shadow-lg rounded-xl p-8 max-w-4xl w-full text-left">
                <h1 className="text-3xl font-bold text-gray-800 mb-6">🏢 Company Research</h1>
                <p className="text-gray-600 mb-6">Get an AI-generated briefing on a company, including recent news, culture, and interview focus areas.</p>

                <div className="flex gap-4 mb-8">
                    <input type="text" className="flex-grow p-3 border border-gray-300 rounded-md focus:ring-blue-500 focus:border-blue-500 text-lg shadow-sm" placeholder="e.g., Google, Microsoft..." value={companyName} onChange={(e) => setCompanyName(e.target.value)} />
                    <button onClick={handleSubmit} disabled={isLoading} className={`py-3 px-8 text-lg font-semibold rounded-full shadow-md transition-all duration-300 ease-in-out transform hover:scale-105 ${isLoading ? 'bg-gray-400 cursor-not-allowed' : 'bg-gradient-to-r from-blue-500 to-blue-600 hover:from-blue-600 hover:to-blue-700'} text-white focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-blue-500`}>
                        {isLoading ? 'Researching...' : 'Get Briefing'}
                    </button>
                </div>

                {error && <MessageBox message={error} onClose={() => setError(null)} />}

                {isLoading && (
                    <div className="text-center p-6">
                        <div className="animate-spin rounded-full h-12 w-12 border-t-2 border-b-2 border-blue-500 mx-auto"></div>
                        <p className="mt-4 text-lg font-semibold text-gray-700">AI is gathering intel...</p>
                    </div>
                )}

                {briefing && (
                    <div className="space-y-6">
                        <div className="bg-white p-6 rounded-2xl shadow-lg border border-gray-200">
                            <h2 className="text-2xl font-bold text-gray-800 mb-3">Company Overview</h2>
                            <p className="text-gray-600">{briefing.companyOverview}</p>
                        </div>
                        <div className="bg-white p-6 rounded-2xl shadow-lg border border-gray-200">
                            <h2 className="text-2xl font-bold text-gray-800 mb-3">Recent News</h2>
                            <ul className="list-disc list-inside text-gray-600 space-y-2">
                                {briefing.recentNews.map((news, i) => <li key={i}>{news}</li>)}
                            </ul>
                        </div>
                        <div className="bg-white p-6 rounded-2xl shadow-lg border border-gray-200">
                            <h2 className="text-2xl font-bold text-gray-800 mb-3">Company Culture</h2>
                            <p className="text-gray-600">{briefing.companyCulture}</p>
                        </div>
                         <div className="bg-white p-6 rounded-2xl shadow-lg border border-gray-200">
                            <h2 className="text-2xl font-bold text-gray-800 mb-3">Interview Focus</h2>
                            <p className="text-gray-600">{briefing.interviewFocus}</p>
                        </div>
                    </div>
                )}
                 <button onClick={onBack} className="mt-8 w-full py-3 px-8 text-lg font-semibold rounded-full shadow-md transition-all duration-300 ease-in-out bg-gradient-to-r from-gray-500 to-gray-600 hover:from-gray-600 hover:to-gray-700 text-white focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-gray-400 transform hover:scale-105">
                    Back to Modules
                </button>
            </div>
        </div>
    );
};

// ** NEW ** Component for Government Exam Interview Prep
const GovtExamInput = ({ onStartGovtInterview, onBackToModules, isLoadingQuestion }) => {
    const [examType, setExamType] = useState('state');
    const [selectedState, setSelectedState] = useState('');
    const [examName, setExamName] = useState('');
    const [role, setRole] = useState('');
    const [error, setError] = useState('');

    const indianStates = [
        "Andhra Pradesh", "Arunachal Pradesh", "Assam", "Bihar", "Chhattisgarh", "Goa", "Gujarat", "Haryana", "Himachal Pradesh", 
        "Jharkhand", "Karnataka", "Kerala", "Madhya Pradesh", "Maharashtra", "Manipur", "Meghalaya", "Mizoram", "Nagaland", 
        "Odisha", "Punjab", "Rajasthan", "Sikkim", "Tamil Nadu", "Telangana", "Tripura", "Uttar Pradesh", "Uttarakhand", 
        "West Bengal", "Andaman and Nicobar Islands", "Chandigarh", "Dadra and Nagar Haveli and Daman and Diu", 
        "Delhi", "Jammu and Kashmir", "Ladakh", "Lakshadweep", "Puducherry"
    ];

    const handleSubmit = () => {
        if ((examType === 'state' && !selectedState) || !examName.trim() || !role.trim()) {
            setError('Please fill out all fields to generate relevant questions.');
            return;
        }
        setError('');
        onStartGovtInterview('govtExam', { examType, state: selectedState, examName, role });
    };

    return (
        <div className="flex flex-col items-center justify-center min-h-screen bg-gray-100 p-4 font-inter">
            {error && <MessageBox message={error} onClose={() => setError(null)} />}
            <div className="bg-white shadow-lg rounded-xl p-8 max-w-2xl w-full text-left">
                <h1 className="text-3xl font-bold text-gray-800 mb-6">🏛️ Government Exam Interview Prep</h1>
                <p className="text-gray-600 mb-6">Select the type of exam and provide details to get tailored interview questions for government roles.</p>
                <div className="space-y-6">
                    <div>
                        <label className="block text-gray-700 text-lg font-medium mb-2">Exam Level</label>
                        <div className="flex gap-4 rounded-lg p-1 bg-gray-200 w-full">
                            <button onClick={() => setExamType('state')} className={`w-1/2 py-2 rounded-md font-semibold transition-colors ${examType === 'state' ? 'bg-white shadow text-amber-700' : 'text-gray-600'}`}>State Wise Exams</button>
                            <button onClick={() => setExamType('central')} className={`w-1/2 py-2 rounded-md font-semibold transition-colors ${examType === 'central' ? 'bg-white shadow text-amber-700' : 'text-gray-600'}`}>Central Exams</button>
                        </div>
                    </div>
                    {examType === 'state' && (
                        <div>
                            <label htmlFor="state-select" className="block text-gray-700 text-lg font-medium mb-2">State / Union Territory</label>
                            <select id="state-select" value={selectedState} onChange={(e) => setSelectedState(e.target.value)} className="w-full p-3 border border-gray-300 rounded-md focus:ring-amber-500 focus:border-amber-500 text-lg shadow-sm bg-white">
                                <option value="">Select State</option>
                                {indianStates.map(state => <option key={state} value={state}>{state}</option>)}
                            </select>
                        </div>
                    )}
                    <div>
                        <label htmlFor="exam-name" className="block text-gray-700 text-lg font-medium mb-2">Exam Name</label>
                        <input type="text" id="exam-name" value={examName} onChange={(e) => setExamName(e.target.value)} className="w-full p-3 border border-gray-300 rounded-md focus:ring-amber-500 focus:border-amber-500 text-lg shadow-sm" placeholder={examType === 'state' ? "e.g., TNPSC Group 1" : "e.g., UPSC Civil Services"} />
                    </div>
                     <div>
                        <label htmlFor="govt-role" className="block text-gray-700 text-lg font-medium mb-2">Target Role / Service</label>
                        <input type="text" id="govt-role" value={role} onChange={(e) => setRole(e.target.value)} className="w-full p-3 border border-gray-300 rounded-md focus:ring-amber-500 focus:border-amber-500 text-lg shadow-sm" placeholder={examType === 'state' ? "e.g., Deputy Collector" : "e.g., Indian Administrative Service (IAS)"} />
                    </div>
                </div>
                <div className="flex justify-center gap-4 mt-8">
                    <button onClick={handleSubmit} disabled={isLoadingQuestion} className={`py-3 px-8 text-lg font-semibold rounded-full shadow-md transition-all duration-300 ease-in-out transform hover:scale-105 ${isLoadingQuestion ? 'bg-gray-400 cursor-not-allowed' : 'bg-gradient-to-r from-amber-500 to-amber-600 hover:from-amber-600 hover:to-amber-700'} text-white focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-amber-500`}>
                        {isLoadingQuestion ? 'Generating...' : 'Start Interview'}
                    </button>
                    <button onClick={onBackToModules} className="py-3 px-8 text-lg font-semibold rounded-full shadow-md bg-gradient-to-r from-gray-500 to-gray-600 hover:from-gray-600 hover:to-gray-700 text-white transform hover:scale-105">Back</button>
                </div>
            </div>
        </div>
    );
};

const VIEWS = {
  DASHBOARD: 'dashboard',
  COMPANY_INPUT: 'companyInput',
  INTERVIEW_SESSION: 'interviewSession',
  MODULE_SUMMARY: 'moduleSummary',
  SAVED_SUMMARIES: 'savedSummaries',
  CUSTOM_SESSION_INPUT: 'customSessionInput',
  CAREER_EXPLORER: 'careerExplorer',
  RESUME_ANALYSIS_INPUT: 'resumeAnalysisInput',
  COMPANY_RESEARCH: 'companyResearch',
  GOVT_EXAM_INPUT: 'govtExamInput'
};

// Main App component
export default function App() {
  const [view, setView] = useState(VIEWS.DASHBOARD);
  const [interviewQuestionsList, setInterviewQuestionsList] = useState([]);
  const [currentQuestionIndex, setCurrentQuestionIndex] = useState(0);
  const [isLoadingQuestion, setIsLoadingQuestion] = useState(false);
  const [questionError, setQuestionError] = useState(null);
  const [isDailyChallengeActive, setIsDailyChallengeActive] = useState(false);
  const [currentStreak, setCurrentStreak] = useState(0);
  const [longestStreak, setLongestStreak] = useState(0);
  const [lastStreakDate, setLastStreakDate] = useState(null);
  const [allQuestionsFeedback, setAllQuestionsFeedback] = useState([]);
  const [overallModuleSummary, setOverallModuleSummary] = useState(null);
  const [isLoadingModuleSummary, setIsLoadingModuleSummary] = useState(false);
  const [currentModuleType, setCurrentModuleType] = useState(null);
  const [currentModuleOptions, setCurrentModuleOptions] = useState({});
  const [careerPaths, setCareerPaths] = useState(null);
  const [isLoadingCareer, setIsLoadingCareer] = useState(false);
  const [careerError, setCareerError] = useState(null);
  const [companyBriefing, setCompanyBriefing] = useState(null);
  const [isLoadingBriefing, setIsLoadingBriefing] = useState(false);
  const [briefingError, setBriefingError] = useState(null);
  const [db, setDb] = useState(null);
  const [auth, setAuth] = useState(null);
  const [userId, setUserId] = useState(null);
  const [isAuthReady, setIsAuthReady] = useState(false);
  const experiences = ['Entry-Level', 'Junior', 'Mid-Level', 'Senior', 'Lead'];
  const appId = typeof __app_id !== 'undefined' ? __app_id : 'default-app-id';


  useEffect(() => {
    const storedCurrentStreak = localStorage.getItem('currentStreak');
    const storedLongestStreak = localStorage.getItem('longestStreak');
    const storedLastStreakDate = localStorage.getItem('lastStreakDate');
    if (storedCurrentStreak) setCurrentStreak(parseInt(storedCurrentStreak, 10));
    if (storedLongestStreak) setLongestStreak(parseInt(storedLongestStreak, 10));
    if (storedLastStreakDate) setLastStreakDate(storedLastStreakDate);
  }, []);

  useEffect(() => {
    const initFirebase = async () => {
      try {
        const firebaseConfig = JSON.parse(typeof __firebase_config !== 'undefined' ? __firebase_config : '{}');
        const app = initializeApp(firebaseConfig);
        const firestoreDb = getFirestore(app);
        const firebaseAuth = getAuth(app);
        setDb(firestoreDb);
        setAuth(firebaseAuth);
        onAuthStateChanged(firebaseAuth, async (user) => {
          if (user) {
            setUserId(user.uid);
          } else {
            try {
              if (typeof __initial_auth_token !== 'undefined' && __initial_auth_token) {
                await signInWithCustomToken(firebaseAuth, __initial_auth_token);
              } else {
                await signInAnonymously(firebaseAuth);
              }
            } catch (error) {
              console.error("Firebase sign-in failed:", error);
              setUserId(crypto.randomUUID());
            }
          }
          setIsAuthReady(true);
        });
      } catch (error) {
        console.error("Firebase initialization failed:", error);
        setQuestionError("Failed to initialize the app (Firebase error).");
        setIsAuthReady(true);
        setUserId(crypto.randomUUID());
      }
    };
    initFirebase();
  }, []);

  const updateStreak = useCallback(() => {
    const today = new Date();
    const todayDateString = today.toDateString();
    let newCurrentStreak = currentStreak;
    let newLongestStreak = longestStreak;
    const yesterday = new Date(today);
    yesterday.setDate(today.getDate() - 1);
    const yesterdayDateString = yesterday.toDateString();
    if (lastStreakDate === todayDateString) {
      return;
    } else if (lastStreakDate === yesterdayDateString) {
      newCurrentStreak += 1;
    } else {
      newCurrentStreak = 1;
    }
    if (newCurrentStreak > newLongestStreak) {
      newLongestStreak = newCurrentStreak;
    }
    setCurrentStreak(newCurrentStreak);
    setLongestStreak(newLongestStreak);
    setLastStreakDate(todayDateString);
    localStorage.setItem('currentStreak', newCurrentStreak.toString());
    localStorage.setItem('longestStreak', newLongestStreak.toString());
    localStorage.setItem('lastStreakDate', todayDateString);
  }, [currentStreak, longestStreak, lastStreakDate]);

  const handleFeedbackReceived = useCallback((questionIndex, feedbackData) => {
    setAllQuestionsFeedback(prevFeedback => {
      const newFeedback = [...prevFeedback];
      newFeedback[questionIndex] = feedbackData;
      return newFeedback;
    });
  }, []);

  const handleStartModuleInterview = async (moduleType, options = {}) => {
    const { 
        company = '', role = '', experience = '',
        customTypes = [], customNumQuestions = 5, customRole = '',
        resume = '', jobDescription = '',
        examType = '', state = '', examName = ''
    } = options;

    setIsLoadingQuestion(true);
    setQuestionError(null);
    setInterviewQuestionsList([]);
    setCurrentQuestionIndex(0);
    setIsDailyChallengeActive(moduleType === 'dailyChallenge');
    setAllQuestionsFeedback([]);
    setOverallModuleSummary(null);
    setCurrentModuleType(moduleType);
    setCurrentModuleOptions(options);

    let prompt = '', responseSchema = { type: "ARRAY", items: { type: "OBJECT", properties: { "question": { "type": "STRING" }, "hrIntent": { "type": "STRING" } } } }, isArrayResponse = true, useGoogleSearch = false;

    try {
        if (moduleType === 'dailyChallenge') {
            const localStorageKey = `dailyChallengeQuestions`;
            const todayDateString = new Date().toDateString();
            const storedData = localStorage.getItem(localStorageKey);
            if (storedData) {
                const parsedData = JSON.parse(storedData);
                if (parsedData.date === todayDateString) {
                    setInterviewQuestionsList(parsedData.questions);
                    setView(VIEWS.INTERVIEW_SESSION);
                    setIsLoadingQuestion(false);
                    return;
                }
            }
        }

        switch (moduleType) {
            case 'behavioral':
                prompt = "Generate an array of 10 unique general behavioral interview questions, each with a brief 'hrIntent'.";
                break;
            case 'technical':
                prompt = "Generate an array of 10 unique general technical interview questions, each with a brief 'hrIntent'.";
                break;
            case 'dailyChallenge':
                prompt = "Generate a single, unique interview question for today's daily challenge (mix of tech/behavioral), with a brief 'hrIntent'.";
                isArrayResponse = false;
                responseSchema = { type: "OBJECT", properties: { "question": { "type": "STRING" }, "hrIntent": { "type": "STRING" } } };
                break;
            case 'companySpecific':
                 prompt = `Generate a list of 8 interview questions for a ${experience} ${role} candidate interviewing at ${company}. Mix behavioral, technical, and company-specific questions. For each, provide a brief 'hrIntent'.`;
                 break;
            case 'custom':
                 prompt = `Generate a list of ${customNumQuestions} interview questions for a ${customRole} role. The questions should cover these topics: ${customTypes.join(', ')}. For each, provide a brief 'hrIntent'.`;
                 break;
            case 'resumeBased':
                prompt = `You are an expert hiring manager. Analyze the provided resume in the context of the given job description. Generate a list of 7 highly relevant interview questions that a real interviewer would ask this specific candidate for this specific role. The questions should be a mix of behavioral and technical, designed to probe the candidate's experience as listed on their resume against the requirements of the job.\n\nJob Description:\n---\n${jobDescription}\n---\n\nCandidate's Resume:\n---\n${resume}\n---\nPlease format the response as a JSON array of objects. Each object should have "question" and "hrIntent" keys.`;
                break;
            case 'govtExam':
                const location = examType === 'state' ? `${state}, India` : 'India';
                prompt = `Generate 20 current, relevant interview questions for the ${examType}-level exam "${examName}" in ${location}, for the role of "${role}". Use web search for up-to-date topics on policy, governance, and current affairs. For each question, provide a brief 'hrIntent'.`;
                useGoogleSearch = true;
                break;
            default:
                setQuestionError(`Module "${moduleType}" is not implemented yet.`);
                setIsLoadingQuestion(false);
                return;
        }
        
        let payload = {
            contents: [{ role: "user", parts: [{ text: prompt }] }],
            generationConfig: { responseMimeType: "application/json", responseSchema }
        };
        if (useGoogleSearch) {
            payload.tools = [{ "google_search": {} }];
        }

        const apiKey = "";
        const apiUrl = `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash-preview-05-20:generateContent?key=${apiKey}`;
        const response = await fetch(apiUrl, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) });

        if (!response.ok) {
            const errorText = await response.text();
            console.error("API Error Response:", errorText);
            throw new Error(`The AI service returned an error (${response.status}). Please check the console for details.`);
        }

        const responseText = await response.text();
        if (!responseText) {
            throw new Error("The AI returned an empty response. Please try again.");
        }
        
        let result;
        try {
            result = JSON.parse(responseText);
        } catch (e) {
            console.error("Failed to parse JSON response:", responseText);
            throw new Error("The AI returned data in an unexpected format.");
        }


        if (!result.candidates || result.candidates.length === 0) {
            console.error("AI response blocked or empty. Full response:", result);
            if (result.promptFeedback && result.promptFeedback.blockReason) {
                 throw new Error(`Request blocked for safety: ${result.promptFeedback.blockReason}. Try rephrasing.`);
            }
            throw new Error("The AI returned no candidates. Please try again.");
        }
 
        const candidate = result.candidates[0];

        if (candidate.finishReason && candidate.finishReason !== 'STOP') {
            throw new Error(`Generation stopped unexpectedly: ${candidate.finishReason}. Please adjust your input.`);
        }

        const jsonString = candidate?.content?.parts?.[0]?.text;

        if (jsonString && jsonString.trim()) {
            try {
                const finalQuestions = JSON.parse(jsonString);
                const questionsArray = isArrayResponse ? finalQuestions : [finalQuestions];
                
                if (!questionsArray || questionsArray.length === 0) {
                    throw new Error("The AI generated an empty list of questions.");
                }

                setInterviewQuestionsList(questionsArray);
                if (moduleType === 'dailyChallenge') {
                    const localStorageKey = `dailyChallengeQuestions`;
                    localStorage.setItem(localStorageKey, JSON.stringify({ date: new Date().toDateString(), questions: questionsArray }));
                }
                setView(VIEWS.INTERVIEW_SESSION);
            } catch (parseError) {
                console.error("Failed to parse AI response JSON:", parseError, "Received string:", jsonString);
                throw new Error("The AI returned data in an unexpected format.");
            }
        } else {
            console.error("AI response was empty or malformed. Full candidate:", candidate);
            throw new Error("The AI did not return any questions. This might be due to the topic or safety settings.");
        }
    } catch (err) {
        setQuestionError(err.message || "An error occurred while generating questions. Please try again.");
        console.error("Error in handleStartModuleInterview:", err);
    } finally {
        setIsLoadingQuestion(false);
    }
};
  
  const handleNavigateQuestion = (direction) => {
    setCurrentQuestionIndex(prevIndex => Math.max(0, Math.min(interviewQuestionsList.length - 1, prevIndex + direction)));
  };

  const handleBackToModules = () => {
    setView(VIEWS.DASHBOARD);
    setInterviewQuestionsList([]);
    setCurrentQuestionIndex(0);
    setQuestionError(null);
    setIsDailyChallengeActive(false);
    setAllQuestionsFeedback([]);
    setOverallModuleSummary(null);
    setIsLoadingModuleSummary(false);
    setCurrentModuleType(null);
    setCareerPaths(null);
    setCareerError(null);
    setCompanyBriefing(null);
    setBriefingError(null);
  };
  
  const handleGenerateResumeQuestions = (jobDescription, resume) => {
    handleStartModuleInterview('resumeBased', { jobDescription, resume });
  };
  
  const saveSummaryToFirestore = async (summaryData) => {
      if (!db || !userId) {
          console.error("Firestore not ready or user not logged in.");
          return;
      }
      try {
          const summaryDocRef = doc(collection(db, `artifacts/${appId}/users/${userId}/summaries`));
          await setDoc(summaryDocRef, {
              summaryData,
              timestamp: serverTimestamp()
          });
          console.log("Summary saved successfully!");
      } catch (error) {
          console.error("Error saving summary to Firestore:", error);
      }
  };

  const handleGenerateModuleSummary = async () => {
      setIsLoadingModuleSummary(true);
      setView(VIEWS.MODULE_SUMMARY);
      
      const moduleTitle = `${currentModuleType.charAt(0).toUpperCase() + currentModuleType.slice(1)} Module`;
      const answeredQuestions = allQuestionsFeedback.filter(f => f);

      if (answeredQuestions.length === 0) {
          setOverallModuleSummary({
              moduleTitle,
              overallFeedback: "You did not answer any questions, so no summary could be generated.",
              keyStrengths: [],
              improvementAreas: [],
              nextSteps: ["Try answering some questions in the next session to get a full performance review."]
          });
          setIsLoadingModuleSummary(false);
          return;
      }

      try {
          const prompt = `
You are an expert career coach. Analyze the candidate's performance across an entire interview practice module based on the collection of questions they answered and the AI feedback they received for each. Provide a concise, encouraging, and actionable overall summary.

Module Type: ${moduleTitle}
Here is the data for each question answered:
${JSON.stringify(answeredQuestions, null, 2)}

Please generate a summary as a JSON object with the following structure:
{
  "moduleTitle": "string",
  "overallFeedback": "A 2-3 sentence high-level summary of their performance.",
  "keyStrengths": ["An array of 2-3 strings highlighting consistent strengths."],
  "improvementAreas": ["An array of 2-3 strings for the most important areas to work on."],
  "nextSteps": ["An array of 2-3 actionable next steps the candidate should take."]
}
`;
          const payload = {
              contents: [{ role: "user", parts: [{ text: prompt }] }],
              generationConfig: {
                  responseMimeType: "application/json",
                  responseSchema: {
                      type: "OBJECT",
                      properties: {
                          "moduleTitle": { "type": "STRING" },
                          "overallFeedback": { "type": "STRING" },
                          "keyStrengths": { "type": "ARRAY", "items": { "type": "STRING" } },
                          "improvementAreas": { "type": "ARRAY", "items": { "type": "STRING" } },
                          "nextSteps": { "type": "ARRAY", "items": { "type": "STRING" } }
                      }
                  }
              }
          };
          const apiKey = "";
          const apiUrl = `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash-preview-05-20:generateContent?key=${apiKey}`;
          const response = await fetch(apiUrl, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) });
          const result = await response.json();

          if (result.candidates?.[0]?.content?.parts?.[0]?.text) {
              const summary = JSON.parse(result.candidates[0].content.parts[0].text);
              setOverallModuleSummary(summary);
              await saveSummaryToFirestore(summary);
          } else {
              throw new Error("Invalid response structure from AI for summary.");
          }
      } catch (err) {
          console.error("Error generating module summary:", err);
          setQuestionError("Failed to generate the final summary.");
          // To avoid a blank screen on error, provide a fallback summary
          setOverallModuleSummary({
              moduleTitle,
              overallFeedback: "An error occurred while generating your summary. Please try another session.",
              keyStrengths: [],
              improvementAreas: [],
              nextSteps: ["Check your internet connection and try again."]
          });
      } finally {
          setIsLoadingModuleSummary(false);
      }
  };


  const handleGenerateCareerPaths = async (role, skills) => {
      setIsLoadingCareer(true);
      setCareerError(null);
      setCareerPaths(null);
      try {
          const prompt = `
Based on a candidate with the role of "${role}" and skills in "${skills}", suggest 3 potential career paths or next-level roles. For each path, provide a title, a brief description, a list of key responsibilities, and a list of recommended skills to learn.

Format the response as a JSON object with a single key "careerPaths", which is an array of objects. Each object should have:
- "pathTitle": string
- "description": string
- "responsibilities": string[]
- "skillsToLearn": string[]
`;
          const payload = {
              contents: [{ role: "user", parts: [{ text: prompt }] }],
              generationConfig: {
                  responseMimeType: "application/json",
                  responseSchema: {
                      type: "OBJECT",
                      properties: {
                          "careerPaths": {
                              type: "ARRAY",
                              items: {
                                  type: "OBJECT",
                                  properties: {
                                      "pathTitle": { "type": "STRING" },
                                      "description": { "type": "STRING" },
                                      "responsibilities": { "type": "ARRAY", "items": { "type": "STRING" } },
                                      "skillsToLearn": { "type": "ARRAY", "items": { "type": "STRING" } }
                                  }
                              }
                          }
                      }
                  }
              }
          };
          const apiKey = "";
          const apiUrl = `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash-preview-05-20:generateContent?key=${apiKey}`;
          const response = await fetch(apiUrl, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) });
          const result = await response.json();
          if (result.candidates?.[0]?.content?.parts?.[0]?.text) {
              const parsedResult = JSON.parse(result.candidates[0].content.parts[0].text);
              setCareerPaths(parsedResult.careerPaths);
          } else {
              setCareerError("Could not generate career paths. Please try again.");
              console.error("AI career path response unexpected:", result);
          }
      } catch (err) {
          setCareerError("An error occurred while exploring career paths.");
          console.error("Error fetching career paths:", err);
      } finally {
          setIsLoadingCareer(false);
      }
  };

  const handleGenerateCompanyBriefing = async (companyName) => {
      setIsLoadingBriefing(true);
      setBriefingError(null);
      setCompanyBriefing(null);
      try {
          const prompt = `Act as a career coach preparing a candidate for an interview at "${companyName}". Provide a concise briefing covering the following key areas. Use your search capabilities to find the most recent and relevant information.

1.  **Company Overview**: What does the company do? What is their mission?
2.  **Recent News**: Summarize 2-3 significant news articles or developments from the last 6 months.
3.  **Company Culture**: Describe the work environment and company values.
4.  **Interview Focus**: What are the common types of questions or skills they look for in interviews at this company?

Please format the response as a JSON object with keys: "companyOverview", "recentNews" (an array of strings), "companyCulture", and "interviewFocus".`;
          
          const payload = {
              contents: [{ role: "user", parts: [{ text: prompt }] }],
              tools: [{ "google_search": {} }],
              generationConfig: {
                  responseMimeType: "application/json",
                  responseSchema: {
                      type: "OBJECT",
                      properties: {
                          "companyOverview": { "type": "STRING" },
                          "recentNews": { "type": "ARRAY", "items": { "type": "STRING" } },
                          "companyCulture": { "type": "STRING" },
                          "interviewFocus": { "type": "STRING" }
                      }
                  }
              }
          };

        const apiKey = "";
        const apiUrl = `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash-preview-05-20:generateContent?key=${apiKey}`;
        const response = await fetch(apiUrl, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) });
        const result = await response.json();

        if (result.candidates?.[0]?.content?.parts?.[0]?.text) {
            const parsedResult = JSON.parse(result.candidates[0].content.parts[0].text);
            setCompanyBriefing(parsedResult);
        } else {
            setBriefingError("Could not retrieve company information. Please check the company name and try again.");
            console.error("AI briefing response unexpected:", result);
        }
      } catch (err) {
          setBriefingError("An error occurred while researching the company.");
          console.error("Error fetching company briefing:", err);
      } finally {
          setIsLoadingBriefing(false);
      }
  };
  
    const renderView = () => {
        if (isLoadingModuleSummary) {
            return <OverallModuleSummary isLoading={true} />;
        }
        
        switch(view) {
            case VIEWS.DASHBOARD:
                return (
                    <div className="flex flex-col items-center justify-center min-h-screen bg-gradient-to-br from-purple-500 to-indigo-600 p-4 font-inter">
                      <div className="bg-white shadow-2xl rounded-xl p-8 max-w-5xl w-full text-center">
                        <h1 className="text-4xl font-extrabold text-gray-800 mb-4">Interview Prep Pro</h1>
                        <p className="text-lg text-gray-600 mb-8">Practice common interview questions and get instant AI feedback.</p>
                        <div className="flex flex-wrap justify-center gap-4 mb-10">
                          <div className="bg-yellow-100 text-yellow-800 px-6 py-3 rounded-full flex items-center shadow-md"><span className="text-2xl mr-2">🔥</span><span className="text-lg font-semibold">Current Streak: {currentStreak} days</span></div>
                          <div className="bg-yellow-100 text-yellow-800 px-6 py-3 rounded-full flex items-center shadow-md"><span className="text-2xl mr-2">🏆</span><span className="text-lg font-semibold">Longest Streak: {longestStreak} days</span></div>
                        </div>
                        <div className="grid grid-cols-1 md:grid-cols-3 lg:grid-cols-4 gap-6">
                          <ModuleCard title="Behavioral Questions" description="Master your soft skills and situational responses." questionsCount="10 Questions" bgColor="bg-blue-600" onClick={() => handleStartModuleInterview('behavioral')} />
                          <ModuleCard title="Technical Questions" description="Brush up on core technical concepts." questionsCount="10 Questions" bgColor="bg-green-600" onClick={() => handleStartModuleInterview('technical')} />
                          <ModuleCard title="Daily Challenge" description="A new AI-generated question every day!" questionsCount="1 Question" bgColor="bg-red-600" onClick={() => handleStartModuleInterview('dailyChallenge')} />
                          <ModuleCard title="Company-Specific" description="Get questions tailored to your target company." questionsCount="AI Generated" bgColor="bg-purple-600" onClick={() => setView(VIEWS.COMPANY_INPUT)} />
                          <ModuleCard title="📄 Resume-Based Interview" description="Get questions from your resume and a job description." questionsCount="AI Generated" bgColor="bg-cyan-600" onClick={() => setView(VIEWS.RESUME_ANALYSIS_INPUT)} />
                          <ModuleCard title="🏢 Company Research" description="Get an AI briefing on a target company." questionsCount="AI Powered" bgColor="bg-slate-700" onClick={() => setView(VIEWS.COMPANY_RESEARCH)} />
                          <ModuleCard title="🏛️ Government Exams" description="Prepare for State and Central government interviews." questionsCount="AI Generated" bgColor="bg-amber-600" onClick={() => setView(VIEWS.GOVT_EXAM_INPUT)} />
                          <ModuleCard title="✨ Career Explorer" description="Discover potential career paths based on your skills." questionsCount="AI Powered" bgColor="bg-teal-600" onClick={() => setView(VIEWS.CAREER_EXPLORER)} />
                          <ModuleCard title="⚙️ Custom Session" description="Build your own tailored practice session." questionsCount="Your Choice" bgColor="bg-gray-700" onClick={() => setView(VIEWS.CUSTOM_SESSION_INPUT)} />
                          <ModuleCard title="📚 View Past Summaries" description="Review performance from previous modules." questionsCount="Saved Data" bgColor="bg-sky-700" onClick={() => setView(VIEWS.SAVED_SUMMARIES)} />
                          <ModuleCard title="System Design" description="Prepare for architectural questions." questionsCount="Coming Soon" bgColor="bg-orange-600" onClick={() => setQuestionError("System Design Concepts module coming soon!")} />
                        </div>
                      </div>
                    </div>
                );
            case VIEWS.COMPANY_INPUT:
                 return <CompanyInput onStartCompanyInterview={handleStartModuleInterview} onBackToModules={handleBackToModules} isLoadingQuestion={isLoadingQuestion} experiences={experiences} />;
            case VIEWS.CUSTOM_SESSION_INPUT:
                 return <CustomSessionInput onStartCustomInterview={handleStartModuleInterview} onBackToModules={handleBackToModules} isLoadingQuestion={isLoadingQuestion} />;
            case VIEWS.RESUME_ANALYSIS_INPUT:
                return <ResumeAnalysisInput onGenerate={handleGenerateResumeQuestions} onBack={handleBackToModules} isLoading={isLoadingQuestion} />;
            case VIEWS.COMPANY_RESEARCH:
                return <CompanyResearchView onGenerate={handleGenerateCompanyBriefing} onBack={handleBackToModules} briefing={companyBriefing} isLoading={isLoadingBriefing} error={briefingError} setError={setBriefingError} />;
            case VIEWS.INTERVIEW_SESSION:
                 return <InterviewSession interviewQuestionsList={interviewQuestionsList} currentQuestionIndex={currentQuestionIndex} onNavigateQuestion={handleNavigateQuestion} onNewInterview={handleBackToModules} company={currentModuleOptions.company} role={currentModuleOptions.role} experience={currentModuleOptions.experience} isDailyChallengeActive={isDailyChallengeActive} updateStreak={updateStreak} onFeedbackReceived={handleFeedbackReceived} onFinishModule={handleGenerateModuleSummary} />;
            case VIEWS.MODULE_SUMMARY:
                return <OverallModuleSummary summaryData={overallModuleSummary} onBackToModules={handleBackToModules} isLoading={isLoadingModuleSummary} />;
            case VIEWS.SAVED_SUMMARIES:
                return <SavedSummariesView onBackToModules={handleBackToModules} db={db} userId={userId} isAuthReady={isAuthReady} />;
            case VIEWS.CAREER_EXPLORER:
                return <CareerExplorerView onBackToModules={handleBackToModules} careerPaths={careerPaths} isLoading={isLoadingCareer} error={careerError} setError={setCareerError} onGenerate={handleGenerateCareerPaths} />;
            case VIEWS.GOVT_EXAM_INPUT:
                return <GovtExamInput onStartGovtInterview={handleStartModuleInterview} onBackToModules={handleBackToModules} isLoadingQuestion={isLoadingQuestion} />;
            default:
                return <div>View not found</div>;
        }
    };

  return (
    <div className="min-h-screen bg-gray-100 font-inter">
      {questionError && <MessageBox message={questionError} onClose={() => setQuestionError(null)}/>}
      {isLoadingQuestion && (
        <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50">
            <div className="text-center text-white">
                <div className="animate-spin rounded-full h-16 w-16 border-t-4 border-b-4 border-white mx-auto"></div>
                <p className="mt-4 text-xl">AI is generating your questions...</p>
            </div>
        </div>
      )}
      {renderView()}
    </div>
  );
}

