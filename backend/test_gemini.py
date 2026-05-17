import os
from google import genai
from dotenv import load_dotenv

load_dotenv()

def test_gemini():
    api_key = os.getenv("GOOGLE_API_KEY")
    client = genai.Client(api_key=api_key)
    
    print("Probando gemini-2.5-flash...")
    try:
        response = client.models.generate_content(
            model="gemini-2.5-flash", 
            contents="Hola Gemini, responde con la palabra 'LISTO'."
        )
        print(f"Resultado: {response.text}")
    except Exception as e:
        print(f"Error: {str(e)}")

if __name__ == "__main__":
    test_gemini()
